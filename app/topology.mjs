import { Fragment, jsx as single, jsxs as multiple } from "react/jsx-runtime";

function jsx(type, props, key) {
  return (Array.isArray(props.children) ? multiple : single)(type, props, key);
}

function deviceLabel(name) {
  return name.split(/\s+\(/, 1)[0].trim();
}

function deviceRole(name) {
  const label = deviceLabel(name);
  const description = name.slice(label.length);
  if (/\b(?:router|iosv|csr1000v)\b/i.test(description) && !/\biosv[- ]?l2\b/i.test(description) ||
      /(?:^|[-_])(?:r|rtr|router)\d*$/i.test(label)) return 'Router';
  if (/\b(?:switch|iosvl2|iosv-l2)\b/i.test(description) ||
      /(?:^|[-_])(?:sw|switch)\d*$/i.test(label)) return 'Switch';
  if (/\b(?:vpcs|workstation|host)\b/i.test(description) ||
      /^(?:pc|vpc|host)(?:[-_]|\d|$)/i.test(label)) return 'End device';
  return '';
}

function rootPriority({ role }) {
  return role === 'Router' ? 3 : role === 'Switch' ? 2 : role === 'End device' ? 0 : 1;
}

export function layoutTopology({ devices, links }) {
  const nodes = new Map();
  function addNode(name, label) {
    if (!nodes.has(label)) nodes.set(label, { name, label, role: deviceRole(name), neighbors: new Set() });
    return nodes.get(label);
  }
  for (const device of devices) addNode(device.name, deviceLabel(device.name));

  const knownLabels = [...nodes.keys()].sort((a, b) => b.length - a.length);
  function endpointNode(endpoint) {
    const label = knownLabels.find(name =>
      endpoint === name || /^[\s:/]/.test(endpoint.slice(name.length)) && endpoint.startsWith(name)
    );
    return label ? nodes.get(label) : addNode(endpoint, endpoint);
  }

  const edges = links.map(link => {
    const from = endpointNode(link.source);
    const to = endpointNode(link.destination);
    if (from !== to) {
      from.neighbors.add(to);
      to.neighbors.add(from);
    }
    return { from, to, source: link.source, destination: link.destination, label: link.source + ' ↔ ' + link.destination };
  });

  const remaining = new Set(nodes.values());
  const rows = [];
  while (remaining.size) {
    const root = [...remaining].reduce((best, node) =>
      rootPriority(node) > rootPriority(best) ||
      (rootPriority(node) === rootPriority(best) && node.neighbors.size > best.neighbors.size)
        ? node : best
    );
    remaining.delete(root);
    for (let row = [root]; row.length;) {
      rows.push(row);
      const next = [];
      for (const node of row) {
        for (const neighbor of node.neighbors) {
          if (remaining.delete(neighbor)) next.push(neighbor);
        }
      }
      row = next;
    }
  }

  const width = Math.max(360, ...rows.map(row => row.length * 182 + 24));
  rows.forEach((row, index) => row.forEach((node, column) => {
    node.x = width / 2 + (column - (row.length - 1) / 2) * 182;
    node.y = 47 + index * 128;
  }));
  return { nodes: [...nodes.values()], edges, width, height: Math.max(0, rows.length * 128 - 24) };
}

function renderEdge(jsx, edge, index) {
  const { from, to, source, destination, label } = edge;
  const title = label;
  if (from === to) {
    return jsx('span', {
      className: 'topology-loop', title, style: { left: from.x + 45, top: from.y - 37 },
    }, index);
  }

  const line = (x1, y1, x2, y2, key) => jsx('span', {
    className: 'topology-edge', title,
    style: {
      left: Math.min(x1, x2),
      top: Math.min(y1, y2),
      width: Math.max(1, Math.abs(x1 - x2)),
      height: Math.max(1, Math.abs(y1 - y2)),
    },
  }, key);
  if (from.y === to.y) return line(from.x, from.y, to.x, to.y, index);

  const [upper, lower, upperEndpoint, lowerEndpoint] = from.y < to.y
    ? [from, to, source, destination] : [to, from, destination, source];
  const bendY = (upper.y + lower.y) / 2 - 12;
  const shift = Math.max(-44, Math.min(44, (lower.x - upper.x) / 3));
  const upperX = upper.x + shift;
  const portAt = (endpoint, node) => endpoint.startsWith(node.label)
    ? /^\s*[:/]?\s*([a-z][a-z0-9.-]*\d[\w./:-]*)/i.exec(endpoint.slice(node.label.length))?.[1]
    : undefined;
  const port = portAt(upperEndpoint, upper) || portAt(lowerEndpoint, lower);
  return jsx('div', {
    children: [
      line(upperX, upper.y, upperX, bendY, 'upper'),
      line(upperX, bendY, lower.x, bendY, 'branch'),
      line(lower.x, bendY, lower.x, lower.y, 'lower'),
      port && jsx('span', {
        className: 'topology-port',
        title,
        style: { left: lower.x, top: (bendY + lower.y - 24) / 2 },
        children: port,
      }),
    ],
  }, index);
}

export function renderTopology(jsx, lab) {
  const { nodes, edges, width, height } = layoutTopology(lab);
  if (!nodes.length) return null;

  return jsx('div', {
    className: 'topology-scroll',
    role: 'region',
    'aria-label': 'Scrollable network diagram',
    tabIndex: 0,
    children: jsx('div', {
      className: 'topology-canvas',
      'aria-hidden': true,
      style: { width, height },
      children: [
        ...edges.map((edge, index) => renderEdge(jsx, edge, index)),
        ...nodes.map(node => jsx('div', {
          className: 'topology-node',
          'data-role': node.role || undefined,
          style: { left: node.x, top: node.y },
          title: node.name,
          children: node.role && node.role !== 'End device'
            ? node.label + ' · ' + node.role : node.label,
        }, node.label)),
      ],
    }),
  });
}

function interfaceRows(device) {
  return device.interfaces.split(/\r?\n/).map(line => {
    const text = line.trim().replace(/^[-*•]\s+/, '');
    if (!text) return null;
    const match = /^([a-z][\w.-]*\d[\d./:-]*[\d.]|[a-z][\w.-]*\d)[:\s]+(.+)$/i.exec(text);
    return match ? { port: match[1].replace(/:$/, ''), detail: match[2] } : { port: '', detail: text };
  }).filter(Boolean);
}

export function resolveTopology(lab) {
  const names = lab.devices.map(device => deviceLabel(device.name)).sort((a, b) => b.length - a.length);
  const usable = endpoint => endpoint.trim() && !/^(unnamed|unknown|n\/?a)$/i.test(endpoint.trim());
  const reported = lab.links.filter(link => usable(link.source) && usable(link.destination));
  if (reported.length && reported.length === lab.links.length) {
    return { ...lab, links: reported, inferred: false };
  }

  const links = [...reported];
  const matchDevice = text => names.find(name => text === name ||
    (text.startsWith(name) && /^[\s:/)]/.test(text.slice(name.length))));
  const devicePair = (a, b) => JSON.stringify([a, b].sort());
  const reportedPairs = new Set(reported.map(link =>
    devicePair(matchDevice(link.source), matchDevice(link.destination))));
  const inferred = new Map();
  for (const device of lab.devices) {
    const name = deviceLabel(device.name);
    for (const { port, detail } of interfaceRows(device)) {
      if (!port) continue;
      const peerText = /\bto\s+(.+)/i.exec(detail)?.[1];
      if (!peerText) continue;
      const peer = matchDevice(peerText);
      if (!peer || peer === name || reportedPairs.has(devicePair(name, peer))) continue;
      const peerPort = /^\s+([a-z][\w./-]*\d[\w./-]*)\b/i.exec(peerText.slice(peer.length))?.[1];
      const pair = devicePair(name, peer);
      const endpoints = inferred.get(pair) ?? new Map();
      if (endpoints.has(name) && endpoints.get(name) !== port) continue;
      endpoints.set(name, port);
      if (peerPort && !endpoints.has(peer)) endpoints.set(peer, peerPort);
      inferred.set(pair, endpoints);
    }
  }
  for (const [pair, ports] of inferred) {
    const [a, b] = JSON.parse(pair);
    const endpoint = name => ports.has(name) ? name + ' ' + ports.get(name) : name;
    links.push({ source: endpoint(a), destination: endpoint(b) });
  }
  return { ...lab, links, inferred: inferred.size > 0 };
}

function table(jsx, columns, rows, className, grouped = false) {
  return jsx('div', {
    className: 'inventory-scroll',
    children: jsx('table', {
      className: 'inventory-table ' + className,
      children: [
        jsx('thead', { children: jsx('tr', {
          children: columns.map(column => jsx('th', { scope: 'col', children: column }, column)),
        }) }),
        ...(grouped ? rows : [jsx('tbody', { children: rows })]),
      ],
    }),
  });
}

export function renderNetwork(lab) {
  const topology = resolveTopology(lab);
  return jsx(Fragment, { children: [
    topology.links.length ? renderTopology(jsx, topology) : jsx('p', {
      className: 'muted', children: 'This report does not identify any link endpoints.',
    }),
    topology.inferred && jsx('p', {
      className: 'topology-note', children: 'Some connections are reconstructed from the reported interface notes.',
    }),
    topology.links.length > 0 && table(jsx, ['Endpoint A', 'Endpoint B'], topology.links.map((link, index) =>
      jsx('tr', { children: [
        jsx('td', { children: link.source }),
        jsx('td', { children: link.destination }),
      ] }, index)
    ), 'endpoint-table'),
  ] });
}

export function renderDevices(devices) {
  const rows = devices.flatMap((device, index) => {
    const name = deviceLabel(device.name);
    const description = device.name.slice(name.length).trim().replace(/^\(|\)$/g, '');
    const interfaces = interfaceRows(device);
    if (!interfaces.length) interfaces.push({ port: '', detail: 'No interface details' });
    return jsx('tbody', { children: interfaces.map(({ port, detail }, row) =>
      jsx('tr', { children: [
        row === 0 && jsx('th', { scope: 'rowgroup', rowSpan: interfaces.length, children: [
          jsx('strong', { children: name }),
          description && jsx('small', { children: description }),
        ] }),
        jsx('td', { className: 'interface-name', children: port || '—' }),
        jsx('td', { children: detail }),
      ] }, row)
    ) }, index);
  });
  return table(jsx, ['Device', 'Interface', 'Configuration'], rows, 'device-table', true);
}
