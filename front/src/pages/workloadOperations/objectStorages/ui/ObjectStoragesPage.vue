<script setup lang="ts">
import {
  PBadge,
  PButtonModal,
  PDefinitionTable,
  PFieldGroup,
  PRadio,
  PRadioGroup,
  PTab,
  PTextInput,
  PToolboxTable,
} from '@cloudforet-test/mirinae';
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import DynamicTableIconButton from '@/shared/ui/Button/dynamicIconButton/DynamicTableIconButton.vue';
import { insertDynamicComponent } from '@/shared/utils';
import { useToolboxTableModel } from '@/shared/hooks/table/toolboxTable/useToolboxTableModel';
import { getCloudProvidersInVms } from '@/shared/hooks/vm';
import {
  BucketDeleteOption,
  deleteMigratedBucket,
  listBucketObjects,
  listMigratedBuckets,
} from '@/entities/objectStorage/api';
import { IMigratedBucket } from '@/entities/objectStorage/model/types';
import { DEFAULT_NAMESPACE } from '@/shared/constants/namespace';
import {
  formatDate,
  showErrorMessage,
  showSuccessMessage,
} from '@/shared/utils';

/**
 * Buckets migrated into the target cloud from an object storage target model
 * (Models > Target Models > an object storage target model > Migrate Buckets). The objects inside a bucket
 * are a data migration (cm-centipede) and are not moved here. cm-beetle's own direct flow,
 * kept for testing, is under System > Develop.
 *
 * Laid out like Infra Workloads: the list with its search, sorting and paging, a row picked to see
 * its objects below. It was a plain table with per-row links, which looked unlike every other
 * workload list. mirinae is kept on purpose until its removal is decided - the screens then change
 * together (DESIGN-MIRINAE §3).
 */
const pageName = 'Object Storages';
const nsId = DEFAULT_NAMESPACE;

function errorText(e: unknown, fallback: string) {
  return (
    (e as any)?.response?.data?.responseData?.message ||
    (e as any)?.response?.data?.message ||
    (e as any)?.message ||
    fallback
  );
}

function formatBytes(bytes?: number) {
  if (bytes === undefined || bytes === null) return '-';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(i ? 1 : 0)} ${units[i]}`;
}

// ── Migrated buckets ─────────────────────────────────────────────────────────
const migrated = ref<IMigratedBucket[]>([]);

const listModel = useToolboxTableModel<any>();
listModel.tableOptions.multiSelect = false;
listModel.tableOptions.sortBy = 'id';
const LIST_FIELDS = [
  { name: 'id', label: 'ID' },
  { name: 'cspResourceName', label: 'Bucket in the cloud' },
  { name: 'provider', label: 'Provider' },
  { name: 'connectionName', label: 'Connection' },
  { name: 'status', label: 'Status' },
];
listModel.tableState.fields = LIST_FIELDS as any;
listModel.querySearchState.keyItemSet = [
  { title: 'columns', items: LIST_FIELDS },
];
watch(migrated, list => {
  listModel.tableState.selectIndex = [];
  listModel.tableState.items = list.map(b => ({
    id: b.id,
    cspResourceName: b.cspResourceName || '-',
    // The same colored badge as the Infra Workloads list; a bucket carries its connection
    // config the way a node does.
    provider: getCloudProvidersInVms([b] as any),
    connectionName: b.connectionName || '-',
    status: b.status || '-',
  })) as any;
});

const selectedId = computed(() => {
  const i = listModel.tableState.selectIndex[0];
  return i === undefined
    ? ''
    : ((listModel.tableState.displayItems[i] as any)?.id ?? '');
});
watch(selectedId, id => {
  tabState.activeTab = 'details';
  // A bucket that was never created has no objects to read.
  const bucket = migrated.value.find(b => b.id === id);
  if (id && bucket?.status === 'Available') handleShowObjects(id);
  else {
    migratedState.objectsFor = '';
    migratedState.objects = [];
  }
});

// ── Details of the picked bucket ─────────────────────────────────────────────
const selectedBucket = computed(
  () => migrated.value.find(b => b.id === selectedId.value) ?? null,
);
const DETAIL_FIELDS = [
  { name: 'id', label: 'Bucket ID' },
  { name: 'cspResourceName', label: 'Bucket in the cloud' },
  { name: 'provider', label: 'Provider' },
  { name: 'region', label: 'Region' },
  { name: 'status', label: 'Status' },
  { name: 'reason', label: 'Failure reason', disableCopy: true },
  { name: 'created', label: 'Created Date Time' },
  { name: 'objects', label: 'Objects', disableCopy: true },
  { name: 'description', label: 'Description' },
];
const SHOWN_OBJECTS = 3;
const detailData = computed(() => {
  const b = selectedBucket.value;
  if (!b) return {};
  const ready = b.conditions?.find(c => c.type === 'Ready');
  const cfg = b.connectionConfig;
  const region =
    cfg?.regionZoneInfo?.assignedRegion || cfg?.regionDetail?.regionName;
  const where = cfg?.regionDetail?.description;
  return {
    id: b.id,
    cspResourceName: b.cspResourceName || '-',
    provider: cfg?.providerName || '-',
    region: region ? (where ? `${region} (${where})` : region) : '-',
    status: b.status || '-',
    // A failed creation keeps the cloud's answer here; nothing else on the screen says why.
    reason:
      ready?.status === 'False' ? ready?.message || ready?.reason || '-' : '-',
    created:
      ready?.status === 'True' ? formatDate(ready?.lastTransitionTime) : '-',
    objects: '',
    description: b.description || '-',
  };
});
const objectsSummary = computed(() => {
  if (selectedBucket.value?.status !== 'Available') return '-';
  if (migratedState.objectsLoading) return 'Loading...';
  const n = migratedState.objects.length;
  if (!n) return 'Empty';
  const names = migratedState.objects
    .slice(0, SHOWN_OBJECTS)
    .map(o => o.key || o.Key)
    .join(', ');
  return `${n} object(s): ${names}${n > SHOWN_OBJECTS ? ', …' : ''}`;
});

// Delete sits in the toolbar as the trash icon, the way Infra Workloads has it. mirinae gives the
// toolbar no slot on that side, so the icon is mounted into it once the table is on screen.
const toolboxTableRef = ref<any>(null);
function mountDeleteButton() {
  const table = toolboxTableRef.value?.$el as HTMLElement | undefined;
  const toolGroup = table?.querySelector('.right-tool-group');
  if (
    !toolGroup ||
    toolGroup.querySelector('[data-testid="os-migrated-delete"]')
  )
    return;
  insertDynamicComponent(
    DynamicTableIconButton,
    { name: 'ic_delete', testid: 'os-migrated-delete' },
    {
      click: () => {
        if (selectedId.value) openDelete(selectedId.value);
      },
    },
    toolGroup as HTMLElement,
    'prepend',
  );
}

const tabState = reactive({
  activeTab: 'details',
  tabs: [{ name: 'details', label: 'Details' }],
});
const migratedState = reactive({
  loading: false,
  objectsFor: '',
  objects: [] as any[],
  objectsLoading: false,
  deleteTarget: '',
  deleteConfirm: '',
  deleteOption: '' as BucketDeleteOption,
  deleting: false,
});

// cm-beetle's delete options (0.6.5). A plain delete fails on a bucket that is not empty;
// emptying keeps the bucket.
const DELETE_OPTIONS: { value: BucketDeleteOption; label: string }[] = [
  { value: '', label: 'Delete (only if the bucket is empty)' },
  { value: 'empty', label: 'Empty the bucket only (the bucket is kept)' },
  { value: 'force', label: 'Empty and delete the bucket' },
];

function openDelete(osId: string) {
  migratedState.deleteTarget = osId;
  migratedState.deleteConfirm = '';
  migratedState.deleteOption = '';
}

async function loadMigrated() {
  migratedState.loading = true;
  try {
    migrated.value = (await listMigratedBuckets(nsId)) ?? [];
  } catch (e) {
    showErrorMessage('failed', errorText(e, 'Could not list the buckets.'));
  } finally {
    migratedState.loading = false;
  }
}

async function handleShowObjects(osId: string) {
  migratedState.objectsFor = osId;
  migratedState.objects = [];
  migratedState.objectsLoading = true;
  try {
    const res = await listBucketObjects(nsId, osId);
    migratedState.objects = res?.objects ?? [];
  } catch (e) {
    showErrorMessage('failed', errorText(e, 'Could not list the objects.'));
  } finally {
    migratedState.objectsLoading = false;
  }
}

async function handleDeleteBucket() {
  migratedState.deleting = true;
  try {
    await deleteMigratedBucket(
      nsId,
      migratedState.deleteTarget,
      migratedState.deleteOption,
    );
    showSuccessMessage(
      'success',
      migratedState.deleteOption === 'empty'
        ? 'Bucket emptied'
        : 'Bucket deleted',
    );
    migratedState.deleteTarget = '';
    migratedState.deleteConfirm = '';
    await loadMigrated();
  } catch (e) {
    showErrorMessage('failed', errorText(e, 'Could not delete the bucket.'));
  } finally {
    migratedState.deleting = false;
  }
}

onMounted(() => {
  loadMigrated();
  nextTick(mountDeleteButton);
});
watch(
  () => migratedState.loading,
  loading => {
    if (!loading) nextTick(mountDeleteButton);
  },
);
</script>

<template>
  <div
    :class="`${pageName}-page page object-storages`"
    data-testid="object-storages-page"
  >
    <header :class="`${pageName}-page-header`">
      <p data-testid="object-storages-header">{{ pageName }}</p>
    </header>
    <section :class="`${pageName}-page-body`" data-testid="os-step-migrated">
      <p-toolbox-table
        ref="toolboxTableRef"
        data-testid="os-migrated-table"
        :items="listModel.tableState.displayItems"
        :fields="listModel.tableState.fields"
        :total-count="listModel.tableState.tableCount"
        :loading="migratedState.loading"
        :sortable="true"
        :sort-by="listModel.tableOptions.sortBy"
        :selectable="true"
        :multi-select="false"
        search-type="query"
        :key-item-sets="listModel.querySearchState.keyItemSet"
        :query-tag="listModel.querySearchState.queryTag"
        :select-index.sync="listModel.tableState.selectIndex"
        :page-size="listModel.tableOptions.pageSize"
        @change="listModel.handleChange"
        @refresh="loadMigrated"
      >
        <!-- Row marker, so a bucket is found by its ID rather than by its position. -->
        <template #col-id-format="{ item }">
          <span
            :data-testid="`os-migrated-${item.id}`"
            :data-status="item.status"
            >{{ item.id }}</span
          >
        </template>
        <template #col-provider-format="{ item }">
          <span data-testid="os-migrated-provider">
            <p-badge
              v-for="(provider, index) in item.provider"
              :key="index"
              :background-color="provider.color"
              class="mr-1"
            >
              {{ provider.name }}
            </p-badge>
          </span>
        </template>
      </p-toolbox-table>
      <p
        v-if="!selectedId"
        class="flex justify-center text-gray-300 text-sm font-normal select-hint"
      >
        Select an item for more details.
      </p>
      <div v-else class="detail">
        <p-tab v-model="tabState.activeTab" :tabs="tabState.tabs">
          <template #details>
            <div class="tab-section-header">
              <p :title="selectedId">{{ selectedId }}</p>
            </div>
            <p-definition-table
              data-testid="os-migrated-detail"
              :fields="DETAIL_FIELDS"
              :data="detailData"
              :block="true"
            >
              <!-- Always render the element: an empty slot makes PDefinitionTable fall back to its default (DESIGN-MIRINAE). -->
              <template #data-reason="{ data }">
                <span
                  :class="{ reason: data !== '-' }"
                  data-testid="os-migrated-reason"
                  >{{ data }}</span
                >
              </template>
              <template #data-objects>
                <span data-testid="os-migrated-objects">{{
                  objectsSummary
                }}</span>
              </template>
            </p-definition-table>
          </template>
        </p-tab>
      </div>
    </section>

    <p-button-modal
      v-if="migratedState.deleteTarget"
      :visible="!!migratedState.deleteTarget"
      size="sm"
      backdrop
      :header-title="`Delete ${migratedState.deleteTarget}?`"
      :disabled="migratedState.deleteConfirm !== migratedState.deleteTarget"
      :loading="migratedState.deleting"
      @confirm="handleDeleteBucket"
      @cancel="migratedState.deleteTarget = ''"
      @close="migratedState.deleteTarget = ''"
    >
      <template #body>
        <p class="hint">This deletes the bucket in the target cloud.</p>
        <p-radio-group
          class="delete-options"
          direction="vertical"
          data-testid="os-migrated-delete-option"
          :data-value="migratedState.deleteOption"
        >
          <p-radio
            v-for="o in DELETE_OPTIONS"
            :key="o.value || 'none'"
            v-model="migratedState.deleteOption"
            :value="o.value"
            :data-testid="`os-migrated-delete-option-${o.value || 'none'}`"
          >
            <span>{{ o.label }}</span>
          </p-radio>
        </p-radio-group>
        <!-- Asked the way the Infra Workloads delete asks: the word to type is shown in the label and
             as the field's placeholder. -->
        <p-field-group required class="mt-8">
          <template #label>
            <span
              >To continue, please enter
              <span class="keyword-highlight">{{
                migratedState.deleteTarget
              }}</span></span
            >
            <p-text-input
              v-model="migratedState.deleteConfirm"
              data-testid="os-migrated-delete-confirm-input"
              :placeholder="migratedState.deleteTarget"
            />
          </template>
        </p-field-group>
      </template>
      <template #confirm-button>
        <span data-testid="os-migrated-delete-confirm">Delete</span>
      </template>
    </p-button-modal>
  </div>
</template>

<style scoped lang="postcss">
.page-header p {
  font-size: 1.5rem;
  font-weight: 700;
}
.intro,
.hint {
  font-size: 0.875rem;
  color: #6b7280;
}
/* Infra Workloads keeps this space with its list's resize handle; there is no handle here. */
.select-hint {
  margin-top: 3.25rem;
}
.detail {
  margin-top: 1rem;
}
.reason {
  color: #dc2626;
  word-break: break-word;
}
.keyword-highlight {
  color: #e53e3e;
  font-weight: bold;
}
.delete-options {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0.5rem 0;
}
.step {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem;
}
.subtitle {
  font-size: 1rem;
  font-weight: 700;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 1rem;
}
.row {
  display: flex;
  align-items: flex-end;
  gap: 0.75rem;
}
.table {
  width: 100%;
  font-size: 0.875rem;
  border: 1px solid #e5e7eb;
  border-collapse: collapse;
}
.table th,
.table td {
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid #f3f4f6;
  text-align: left;
}
.table tbody tr {
  cursor: pointer;
}
.table tbody tr[data-selected='true'] {
  background: #e8f0fe;
}
.warnings {
  font-size: 0.875rem;
  color: #a16207;
  list-style: disc;
  padding-left: 1.25rem;
}
.status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
}
.status[data-status='Success'] {
  color: #15803d;
}
.status[data-status='Error'] {
  color: #dc2626;
}
.status .req {
  font-size: 0.75rem;
  color: #9ca3af;
}
.link {
  color: #2563eb;
  font-size: 0.875rem;
  margin-right: 0.75rem;
}
.link.danger {
  color: #dc2626;
}
</style>
