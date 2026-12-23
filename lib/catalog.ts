import type { Mode } from "./modes";

export type Scenario = {
  topic: string;
  difficulty: string;
  title: string;
  location: string;
  symptoms: string;
  verification: string;
  solution: string;
};

export const catalog: Record<Mode, Scenario[]> = {
  "scratch": [
    {
      "topic": "DHCP",
      "difficulty": "Intermediate",
      "title": "New workstations cannot get an IP address",
      "location": "Branch 04 · Staff network",
      "symptoms": "New staff PCs connect to the switch but fall back to self-assigned IP addresses. Existing PCs with valid leases still reach internal services.",
      "verification": "Restore automatic addressing for the staff VLAN and confirm a new client can renew its lease and reach the gateway.",
      "solution": "The staff VLAN gateway is missing its DHCP relay configuration. Restore the relay to the central DHCP server and retest with a fresh lease."
    },
    {
      "topic": "VLANs",
      "difficulty": "Beginner",
      "title": "A single desk lost network access",
      "location": "Branch 02 · Access switch",
      "symptoms": "A workstation lost access after a desk move. Other staff PCs can reach the gateway.",
      "verification": "Restore connectivity from the moved workstation and verify it can reach the staff gateway.",
      "solution": "The new access port is assigned to the guest VLAN. Correct its access VLAN assignment."
    },
    {
      "topic": "WAN",
      "difficulty": "Advanced",
      "title": "Branch failover drops outbound traffic",
      "location": "Branch 07 · Backup circuit",
      "symptoms": "After the primary circuit goes down, the branch can reach the backup ISP gateway but cannot reach external services.",
      "verification": "Restore outbound connectivity over the backup circuit and verify recovery when the primary returns.",
      "solution": "The backup interface is missing outbound NAT configuration. Apply the branch NAT policy to the backup uplink."
    },
    {
      "topic": "Routing",
      "difficulty": "Beginner",
      "title": "A new subnet cannot reach headquarters",
      "location": "Branch 03 · Edge router",
      "symptoms": "Hosts on a new subnet can reach their local gateway but requests to headquarters time out.",
      "verification": "Restore bidirectional reachability between the new subnet and headquarters.",
      "solution": "Headquarters is missing a route back to the new subnet. Add the return route through the branch link."
    },
    {
      "topic": "Routing",
      "difficulty": "Intermediate",
      "title": "An OSPF neighbor is missing",
      "location": "Branch 05 · WAN transit",
      "symptoms": "The branch transit link is up, but routes learned from the adjacent router have disappeared.",
      "verification": "Restore the adjacency and confirm the expected routes return.",
      "solution": "The two OSPF interfaces have mismatched hello and dead timers. Match the timer settings on the transit link."
    },
    {
      "topic": "Routing",
      "difficulty": "Advanced",
      "title": "Only some branch prefixes reach headquarters",
      "location": "Branch 08 · Route redistribution",
      "symptoms": "HQ learns the original branch networks, but the newly commissioned subnet never appears in its routing table.",
      "verification": "Restore advertisement of the new subnet and preserve existing route policy.",
      "solution": "The redistribution prefix list omits the new subnet. Update the list and confirm the intended routes are advertised."
    },
    {
      "topic": "VLANs",
      "difficulty": "Intermediate",
      "title": "Voice phones fail beyond the access switch",
      "location": "Branch 01 · Voice network",
      "symptoms": "Phones on one switch cannot register, while staff devices on the same switch work normally.",
      "verification": "Restore phone registration on the affected switch.",
      "solution": "The voice VLAN was removed from the uplink trunk allowed list. Restore it and confirm registration."
    },
    {
      "topic": "VLANs",
      "difficulty": "Advanced",
      "title": "An uplink is blocked after a switch replacement",
      "location": "Branch 09 · Switch uplinks",
      "symptoms": "After replacing an access switch, the trunk shows a spanning-tree inconsistency and traffic fails across it.",
      "verification": "Restore the intended trunk behavior and verify spanning tree is stable.",
      "solution": "The replacement switch has a mismatched native VLAN. Align the native VLAN at both ends of the trunk."
    },
    {
      "topic": "DHCP",
      "difficulty": "Beginner",
      "title": "Guest clients no longer get leases",
      "location": "Branch 06 · Guest network",
      "symptoms": "Existing guest clients still work, but devices joining the guest network cannot obtain an address.",
      "verification": "Restore lease allocation and verify a new guest device can reach its gateway.",
      "solution": "The guest DHCP pool has run out of available addresses. Correct the pool capacity and renew a test client."
    },
    {
      "topic": "DHCP",
      "difficulty": "Advanced",
      "title": "New leases on one floor intermittently fail",
      "location": "Branch 10 · Access layer",
      "symptoms": "Clients on one floor sometimes get a lease through the primary uplink but fail after traffic switches to the redundant uplink.",
      "verification": "Verify clients receive valid leases across both uplinks.",
      "solution": "DHCP snooping trust is missing from the redundant uplink. Correct the trust configuration on the uplink and retest failover."
    },
    {
      "topic": "WAN",
      "difficulty": "Beginner",
      "title": "The branch cannot reach the ISP gateway",
      "location": "Branch 11 · WAN edge",
      "symptoms": "Local users can reach the branch router, but the router cannot ping its directly connected ISP gateway.",
      "verification": "Restore reachability to the ISP next hop.",
      "solution": "The WAN interface has an incorrect subnet mask. Apply the mask assigned for the ISP handoff."
    },
    {
      "topic": "WAN",
      "difficulty": "Intermediate",
      "title": "Small pings succeed but file transfers stall",
      "location": "Branch 12 · WAN tunnel",
      "symptoms": "The branch can ping HQ and open new connections, but larger transfers across the tunnel hang.",
      "verification": "Restore reliable file transfers and verify larger traffic can cross the tunnel.",
      "solution": "The effective tunnel MTU is smaller than the endpoints assume. Align tunnel MTU and TCP MSS settings with the underlay."
    },
    {
      "topic": "Spanning Tree",
      "difficulty": "Beginner",
      "title": "The access switch is the root bridge",
      "location": "Branch 13 · Access and distribution",
      "symptoms": "Traffic now crosses a backup uplink even though the preferred uplink is up. The access switch reports itself as root for the staff VLAN.",
      "verification": "Restore the intended root bridge. Verify that staff traffic uses the expected path and that the redundant path remains available.",
      "solution": "The access switch has a lower bridge priority than the distribution switch. Set the intended root priority for the affected VLAN."
    },
    {
      "topic": "Spanning Tree",
      "difficulty": "Intermediate",
      "title": "A healthy uplink no longer forwards",
      "location": "Branch 14 · Redundant access uplinks",
      "symptoms": "A switch uplink is physically up but stopped forwarding after a replacement upstream switch was installed.",
      "verification": "Restore forwarding on the intended uplink and confirm the expected root bridge stays in place.",
      "solution": "Root guard is applied on the port that should receive superior BPDUs. Place root guard at the intended boundary and verify the port role."
    },
    {
      "topic": "EtherChannel",
      "difficulty": "Beginner",
      "title": "Only one member of the uplink bundle works",
      "location": "Branch 15 · Switch pair",
      "symptoms": "The port channel forwards traffic, but one of its two physical links is suspended after a switchport change.",
      "verification": "Bring both links into the bundle and verify traffic still crosses after one member is disconnected.",
      "solution": "One member has different trunk settings. Align its configuration with the port channel and other member."
    },
    {
      "topic": "EtherChannel",
      "difficulty": "Intermediate",
      "title": "One link fails and the whole bundle goes down",
      "location": "Branch 16 · Distribution uplink",
      "symptoms": "After a planned disconnect of one member link, the port channel goes down even though a second member remains up.",
      "verification": "Restore the intended single-link operation and verify the bundle recovers when the removed link returns.",
      "solution": "The minimum active-link threshold is set to two. Restore the design threshold and retest the single-member failure."
    },
    {
      "topic": "Gateway redundancy",
      "difficulty": "Beginner",
      "title": "The backup router stays active after recovery",
      "location": "Branch 17 · HSRP pair",
      "symptoms": "The backup gateway took over correctly during maintenance but remains active after the primary router returns.",
      "verification": "Restore the intended active gateway and verify that failover still works.",
      "solution": "Preemption is disabled on the intended active router. Restore the configured preemption policy."
    },
    {
      "topic": "Gateway redundancy",
      "difficulty": "Intermediate",
      "title": "An upstream outage does not trigger gateway failover",
      "location": "Branch 18 · HSRP pair",
      "symptoms": "The active router loses its WAN uplink. Clients can still reach the virtual gateway, but headquarters is unreachable until the router is restarted.",
      "verification": "Verify the backup takes over when the active router loses its WAN link, with the LAN interfaces left up.",
      "solution": "HSRP tracks the wrong interface. Track the actual WAN path and confirm the configured priority decrement triggers failover."
    },
    {
      "topic": "DNS",
      "difficulty": "Beginner",
      "title": "Staff can connect by address only",
      "location": "Branch 19 · Name resolution",
      "symptoms": "Staff clients can reach the internal application by IP address but cannot resolve its hostname.",
      "verification": "Restore hostname resolution and verify the application opens by name.",
      "solution": "The clients were assigned the wrong DNS resolver. Restore the intended resolver and renew the client settings."
    },
    {
      "topic": "DNS",
      "difficulty": "Intermediate",
      "title": "Public names resolve but internal names fail",
      "location": "Branch 20 · DNS forwarding",
      "symptoms": "Public lookups succeed from the branch, but every lookup for the internal domain times out.",
      "verification": "Restore internal lookups while preserving public resolution.",
      "solution": "The conditional forwarder points to the wrong server. Correct the target for the internal domain."
    },
    {
      "topic": "QoS",
      "difficulty": "Beginner",
      "title": "Calls degrade during large uploads",
      "location": "Branch 21 · WAN edge",
      "symptoms": "Calls remain clear when the link is idle, but audio breaks up during a scheduled backup.",
      "verification": "Verify that the branch classifies and prioritizes voice during a congested upload.",
      "solution": "The voice QoS policy exists but is unattached on WAN egress. Attach it in the intended direction and verify voice class counters."
    },
    {
      "topic": "QoS",
      "difficulty": "Intermediate",
      "title": "Voice traffic lands in the default queue",
      "location": "Branch 22 · WAN policy",
      "symptoms": "The WAN QoS policy is active, but its voice class counters stay at zero during test calls.",
      "verification": "Verify that the voice class matches marked call traffic and that ordinary traffic remains in its intended queue.",
      "solution": "The voice class map matches the wrong DSCP marking. Align the match criterion with the lab voice marking."
    },
    {
      "topic": "QoS",
      "difficulty": "Advanced",
      "title": "Backups stop meeting their transfer window",
      "location": "Branch 23 · WAN policy",
      "symptoms": "Backup traffic is slow even when the WAN has spare capacity. Interactive traffic still performs as expected.",
      "verification": "Restore backup throughput to the agreed rate while preserving the other traffic classes.",
      "solution": "The backup traffic policer is set below the intended rate. Restore its rate and verify conform and drop counters under load."
    }
  ],
  "branch": [
    {
      "topic": "VLANs",
      "difficulty": "Beginner",
      "title": "One user lost access after moving desks",
      "location": "Small Branch · Staff network",
      "symptoms": "One staff workstation can no longer reach its usual services after a desk move. Other staff workstations still work.",
      "verification": "Confirm the moved workstation receives a staff address and can reach the same services as a working staff client.",
      "solution": "The new switch port is in the wrong access VLAN. Restore the staff VLAN assignment and renew the workstation lease."
    },
    {
      "topic": "DHCP",
      "difficulty": "Intermediate",
      "title": "New branch workstations cannot get an address",
      "location": "Small Branch · Staff network",
      "symptoms": "Newly started workstations fail to receive an address. Clients holding a valid lease continue using the branch network.",
      "verification": "Renew a staff client lease and verify its address, default gateway and access to the branch web service.",
      "solution": "In this exercise the branch firewall’s DHCP scope for the staff network is disabled. Restore the staff scope and confirm a new lease is recorded."
    },
    {
      "topic": "DHCP",
      "difficulty": "Advanced",
      "title": "HQ clients in one department cannot renew",
      "location": "Small Branch · HQ access",
      "symptoms": "The main office IT department loses network access as leases expire. Other departments can still obtain addresses.",
      "verification": "Verify an IT client can obtain a fresh lease and confirm another HQ VLAN can still renew.",
      "solution": "The HQ IT VLAN is missing its DHCP relay configuration. Restore the relay on the affected gateway and verify requests reach the central DHCP server."
    },
    {
      "topic": "DNS",
      "difficulty": "Beginner",
      "title": "One branch user can only open the app by IP",
      "location": "Small Branch · Branch web service",
      "symptoms": "The branch web service opens by IP address on the affected workstation but the usual hostname fails. A neighboring workstation can open it by name.",
      "verification": "Resolve the application hostname and confirm the application opens by name from the affected workstation.",
      "solution": "The affected client has an incorrect resolver setting. Restore the intended resolver and retest name resolution."
    },
    {
      "topic": "VLANs",
      "difficulty": "Intermediate",
      "title": "The branch web service is unreachable from local desks",
      "location": "Small Branch · Server network",
      "symptoms": "Staff can still reach the branch gateway, but the branch status page is unavailable. The service responds from its own console.",
      "verification": "Verify reachability from the server network and load the status page from a staff workstation.",
      "solution": "The server’s access port is assigned to the wrong VLAN. Restore its server VLAN assignment and verify the expected gateway and HTTP path."
    },
    {
      "topic": "WAN",
      "difficulty": "Advanced",
      "title": "HQ loses access to the branch status page",
      "location": "Small Branch · HQ-to-branch VPN",
      "symptoms": "Branch staff can still open the local status page. HQ users time out, even though the site-to-site tunnel reports up.",
      "verification": "Restore the intended HQ-to-branch web path and confirm local branch web access still works.",
      "solution": "The branch server subnet is missing from the configured VPN traffic selectors for this exercise. Restore the intended selectors and verify the HTTP path from HQ."
    }
  ]
};
