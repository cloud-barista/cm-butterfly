export interface MciResponseData {
  infra: IMci[]; // tb-0.12.9: cb-tumblebug GetAllInfra wrapper mci→infra (confirmed from source)
}

export type McisTableType =
  | 'nsId'
  | 'name'
  | 'id'
  | 'status'
  | 'provider'
  | 'countTotal'
  | 'countRunning'
  | 'countTerminated'
  | 'countSuspended'
  | 'description'
  | 'deploymentAlgorithm'
  | 'type'
  | 'action'
  | 'sourceModel'
  | 'targetModel'
  | 'migratedAt';

interface Location {
  display: string;
  latitude: number;
  longitude: number;
}

interface RegionZoneInfo {
  assignedRegion: string;
  assignedZone: string;
}

interface RegionDetail {
  regionId: string;
  regionName: string;
  description: string;
  location: Location;
  zones: string[];
}

interface ConnectionConfig {
  configName: string;
  providerName: string;
  driverName: string;
  credentialName: string;
  credentialHolder: string;
  regionZoneInfoName: string;
  regionZoneInfo: RegionZoneInfo;
  regionDetail: RegionDetail;
  regionRepresentative: boolean;
  verified: boolean;
}

export interface IVm {
  resourceType: string;
  id: string;
  uid: string;
  name: string;
  nodeGroupId: string;
  location: Location;
  status: string;
  targetStatus: string;
  targetAction: string;
  networkAgentStatus: string;
  systemMessage: string;
  createdTime: string;
  label: any; // Assuming label can be any type
  description: string;
  // Lower case is what the response actually carries (`region`/`zone`); the capitalised form is
  // kept because older responses used it and reading only one spelling leaves the row blank.
  region: {
    region?: string;
    zone?: string;
    Region?: string;
    Zone?: string;
  };
  publicIP: string;
  sshPort: string;
  publicDNS: string;
  privateIP: string;
  privateDNS: string;
  rootDiskType: string;
  rootDiskSize: string;
  rootDeviceName: string;
  connectionName: string;
  connectionConfig: ConnectionConfig;
  // The CSP's own identifiers for the instance. cb-tumblebug returns both; ours (`id`) does not
  // exist in the CSP console, so these are what a person needs to find the real machine.
  cspResourceId: string;
  cspResourceName: string;
  specId: string;
  cspSpecName: string;
  imageId: string;
  cspImageName: string;
  vNetId: string;
  cspVNetId: string;
  subnetId: string;
  cspSubnetId: string;
  networkInterface: string;
  securityGroupIds: string[];
  dataDiskIds: any; // Assuming dataDiskIds can be any type
  sshKeyId: string;
  cspSshKeyId: string;
  lastloadtestStateResponse?: ILastloadtestStateResponse;
}

interface StatusCount {
  countTotal: number;
  countCreating: number;
  countRunning: number;
  countFailed: number;
  countSuspended: number;
  countRebooting: number;
  countTerminated: number;
  countSuspending: number;
  countResuming: number;
  countTerminating: number;
  countUndefined: number;
}

interface Label {
  'sys.description': string;
  'sys.id': string;
  'sys.labelType': string;
  'sys.manager': string;
  'sys.name': string;
  'sys.namespace': string;
  'sys.uid': string;
}

export interface IMci {
  resourceType: string;
  id: string;
  uid: string;
  name: string;
  status: string;
  statusCount: StatusCount;
  targetStatus: string;
  targetAction: string;
  configureCloudAdaptiveNetwork: string;
  label: Label;
  systemLabel: string;
  systemMessage: string;
  description: string;
  vm: IVm[]; // tb-0.12.9: cb-tumblebug response comes as node[] → adapted to vm at the store boundary
  node?: IVm[]; // cb-tumblebug v0.12.19 raw response field (infra[].node[])
  newVmList: any; // Assuming newVmList can be any type
}

export interface IRunLoadTestRequest {
  agentHostname: string;
  collectAdditionalSystemMetrics: boolean;
  httpReqs: Array<{
    bodyData: string;
    hostname: string;
    method: 'get' | 'post' | 'put' | 'delete';
    path: string;
    port: string;
    protocol: 'http' | 'https';
  }>;
  installLoadGenerator: {
    installLocation: 'local' | 'remote';
  };
  nsId: string;
  mciId: string;
  vmId: string;
  testName: string;
  virtualUsers: string;
  duration: string;
  rampUpTime: string;
  rampUpSteps: string;
}

interface LoadGeneratorServer {
  additionalVmKey: string;
  createdAt: string;
  csp: string;
  id: number;
  label: string;
  lat: string;
  lon: string;
  machineType: string;
  privateIp: string;
  publicIp: string;
  region: string;
  sshPort: string;
  startTime: string;
  status: string;
  updatedAt: string;
  username: string;
  vmId: string;
  zone: string;
}

interface LoadGeneratorInstallInfo {
  createdAt: string;
  id: number;
  installLocation: string;
  installPath: string;
  installType: string;
  installVersion: string;
  loadGeneratorServers: LoadGeneratorServer[];
  privateKeyName: string;
  publicKeyName: string;
  status: string;
  updatedAt: string;
}

// One stage of a load test run (cm-ant FR-MA2-PERF-007-08 steps[]).
//
// cm-ant returns these already shaped as a tree: the top level is the phases
// (precheck · generator_install · agent_install · jmx_prepare · jmeter_run · result_fetch)
// and each phase carries its sub-steps in `children`. A caller that only wants the phases
// can ignore `children` and see what it saw before.
//   status : pending · running · ok · failed · skipped
//   message: short current-status line (e.g. "Checking the metric agent port")
//   detail : verbose diagnosis / error cause (multi-line, shown on a failed step)
//   elapsedSec: whole span once done, or time-so-far while running
export interface ILoadTestExecutionStep {
  seq?: number;
  name: string;
  status: string;
  attempt?: number;
  startAt?: string;
  finishAt?: string;
  message?: string;
  detail?: string;
  elapsedSec?: number;
  children?: ILoadTestExecutionStep[];
}

export interface ILastloadtestStateResponse {
  compileDuration: string;
  // The *uid of the target node* as recorded by cm-ant. A node id is a name and names are
  // reused, so without this there is no way to tell whether a result belongs to the VM on
  // screen. Records written before this was added do not carry it.
  nodeUid?: string;
  createdAt: string;
  executionDuration: string;
  executionStatus: string;
  id: number;
  loadGeneratorInstallInfo: LoadGeneratorInstallInfo;
  loadTestKey: string;
  startAt: string;
  finishAt?: string;
  totalExpectedExecutionSecond: number;
  updatedAt: string;
  // Fine-grained progress (cm-ant FR-007-08). Absent on older cm-ant.
  failureMessage?: string;
  steps?: ILoadTestExecutionStep[];
}
