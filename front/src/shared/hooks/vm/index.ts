import { IVm } from '@/entities/mci/model';

// An infra with no nodes yet (just created, or all nodes removed) arrives with no node/vm key
// at all. That is not an error, it just means "no nodes", so treat it as an empty list.
export function getCloudProvidersInVms(vms?: IVm[] | null) {
  const provider: { [key: string]: any } = {};

  (vms ?? []).forEach(vm => {
    const providerName = vm?.connectionConfig?.providerName;
    if (providerName) {
      provider[providerName] ||= providerColor(providerName);
    }
  });

  return Object.values(provider);
}

function providerColor(provider: string) {
  const upperCaseProvider = provider.toUpperCase();

  // The badge text is white, so the fallback must be dark enough to read: the old light grey
  // made every provider missing below (alibaba, gcp, ...) unreadable.
  let color = '#6B7280';
  switch (upperCaseProvider) {
    case 'AWS':
      color = '#FF9900';
      break;
    case 'GOOGLE':
    case 'GCP':
      color = '#4387F4';
      break;
    case 'ALIBABA':
      color = '#FF6A00';
      break;
    case 'NCP':
      color = '#03C75A';
      break;
    case 'IBM':
      color = '#0F62FE';
      break;
    case 'TENCENT':
      color = '#006EFF';
      break;
    case 'KT':
      color = '#E60012';
      break;
    case 'AZURE':
      color = '#00BCF0';
      break;
    case 'NHN':
      color = '#125DE6';
      break;
  }

  return {
    name: provider,
    color: color,
  };
}
