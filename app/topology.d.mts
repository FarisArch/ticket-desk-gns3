import type { ReactNode } from "react";
import type { LabDetails } from "../lib/lab-status";

export function renderNetwork(lab: LabDetails): ReactNode;
export function renderDevices(devices: LabDetails["devices"]): ReactNode;
