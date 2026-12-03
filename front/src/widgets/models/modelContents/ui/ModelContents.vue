<script setup lang="ts">
import { PToolboxTable } from '@cloudforet-test/mirinae';
import { computed, onBeforeUnmount, onMounted, reactive, watch } from 'vue';
import { useToolboxTableModel } from '@/shared/hooks/table/toolboxTable/useToolboxTableModel';
import {
  bucketRows,
  contentTabOf,
  sourceServerRows,
  targetServerRows,
} from '@/widgets/models/modelContents/model/contents';

/**
 * The second tab of a model's detail: what the model holds, a few fields per item. See
 * model/contents.ts for what is shown and why.
 *
 * It is laid out like the Connections tab of a source service - a title, then the list with its
 * search, sorting and paging - without the add, edit or delete actions: nothing is changed here.
 * Nor is there a refresh button: the list is read from the model already loaded, so there is
 * nothing to fetch again here; the model list's own refresh reloads it.
 */
interface IProps {
  model: any;
}
const props = defineProps<IProps>();

const tab = computed(() => (props.model ? contentTabOf(props.model) : null));
const isTarget = computed(() => props.model?.modelStage === 'target');

// The title is the name of the model the list belongs to, where the Connections tab shows its own
// title: a list alone, with the selected row far above, read as if it belonged to nothing (ETRI
// asked for the selected model's name to stay in view).
const SERVER_FIELDS_SOURCE = [
  { name: 'name', label: 'Hostname' },
  { name: 'machineIds', label: 'Machine ID' },
  { name: 'os', label: 'OS' },
  { name: 'cpuMemory', label: 'vCPU / Memory' },
  { name: 'spec', label: 'Spec' },
  { name: 'portsText', label: 'Listening ports' },
];
const SERVER_FIELDS_TARGET = [
  { name: 'name', label: 'Node group' },
  { name: 'machineIds', label: 'Source machine' },
  { name: 'os', label: 'OS' },
  { name: 'cpuMemory', label: 'vCPU / Memory' },
  { name: 'spec', label: 'Spec' },
  { name: 'portsText', label: 'Open ports' },
];
const BUCKET_FIELDS_SOURCE = [
  { name: 'name', label: 'Bucket' },
  { name: 'versioning', label: 'Versioning' },
  { name: 'encryption', label: 'Encryption' },
  { name: 'public', label: 'Public' },
  { name: 'cors', label: 'CORS' },
  { name: 'size', label: 'Size' },
  { name: 'objects', label: 'Objects' },
];
const BUCKET_FIELDS_TARGET = [
  { name: 'sourceBucket', label: 'Source bucket' },
  { name: 'name', label: 'Target bucket name' },
  { name: 'versioning', label: 'Versioning' },
  { name: 'cors', label: 'CORS' },
];

const listed = computed(() => {
  if (tab.value === 'servers') {
    const rows = isTarget.value
      ? targetServerRows(props.model)
      : sourceServerRows(props.model);
    return {
      fields: isTarget.value ? SERVER_FIELDS_TARGET : SERVER_FIELDS_SOURCE,
      // The ports stay a list for the cell; their text is what search and sorting read.
      items: rows.map(r => ({ ...r, portsText: r.ports.join(', ') })),
      unit: 'server(s)',
    };
  }
  if (tab.value === 'buckets') {
    return {
      fields: isTarget.value ? BUCKET_FIELDS_TARGET : BUCKET_FIELDS_SOURCE,
      items: bucketRows(props.model),
      unit: 'bucket(s)',
    };
  }
  return { fields: [], items: [], unit: '' };
});

const tableModel = useToolboxTableModel<any>();
tableModel.tableOptions.selectable = false;
tableModel.tableOptions.multiSelect = false;

watch(
  listed,
  v => {
    tableModel.tableState.fields = v.fields as any;
    tableModel.querySearchState.keyItemSet = [
      { title: 'columns', items: v.fields },
    ];
    tableModel.tableState.items = v.items as any;
  },
  { immediate: true },
);

// Up to three ports read inline; more are cut with "…", which opens the full list. The list is
// placed against the window, not the cell: the table scrolls inside its own box and would cut it.
const SHOWN_PORTS = 3;
const layer = reactive({ key: '', ports: [] as string[], top: 0, left: 0 });

function togglePorts(item: any, e: MouseEvent) {
  if (layer.key === item.key) {
    layer.key = '';
    return;
  }
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  layer.key = item.key;
  layer.ports = item.ports;
  layer.top = rect.bottom + 6;
  layer.left = Math.max(8, rect.right - 260);
}
function closeLayer() {
  layer.key = '';
}
onMounted(() => {
  document.addEventListener('click', closeLayer);
  window.addEventListener('scroll', closeLayer, true);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', closeLayer);
  window.removeEventListener('scroll', closeLayer, true);
});
</script>

<template>
  <div class="model-contents" :data-tab="tab ?? ''">
    <div class="tab-section-header">
      <div class="contents-heading">
        <p
          class="contents-title"
          :title="model?.userModelName"
          data-testid="model-contents-name"
        >
          {{ model?.userModelName || '-' }}
        </p>
      </div>
    </div>

    <p-toolbox-table
      v-if="tab === 'servers' || tab === 'buckets'"
      :data-testid="tab === 'servers' ? 'model-servers' : 'os-model-buckets'"
      :items="tableModel.tableState.displayItems"
      :fields="tableModel.tableState.fields"
      :total-count="tableModel.tableState.tableCount"
      :sortable="true"
      sort-by="name"
      :selectable="false"
      search-type="query"
      :key-item-sets="tableModel.querySearchState.keyItemSet"
      :query-tag="tableModel.querySearchState.queryTag"
      :page-size="tableModel.tableOptions.pageSize"
      :refreshable="false"
      @change="tableModel.handleChange"
    >
      <!-- Each row carries a marker so a row can be found by what it is about, not by its position. -->
      <template #col-name-format="{ item }">
        <span
          :data-testid="
            tab === 'servers'
              ? `model-server-${item.key}`
              : `os-model-bucket-${item.key}`
          "
          :data-versioning="item.versioning"
          :data-size="item.size"
          >{{ item.name }}</span
        >
      </template>
      <template #col-machineIds-format="{ item }">
        <span :title="item.machineIdsFull">{{ item.machineIds }}</span>
      </template>
      <template #col-portsText-format="{ item }">
        <span class="ports" data-testid="model-server-ports">
          <template v-if="!item.ports || !item.ports.length">-</template>
          <template v-else>
            {{ item.ports.slice(0, SHOWN_PORTS).join(', ') }}
            <button
              v-if="item.ports.length > SHOWN_PORTS"
              type="button"
              class="more"
              :aria-expanded="layer.key === item.key ? 'true' : 'false'"
              :aria-label="`All ${item.ports.length} ports`"
              data-testid="model-server-ports-more"
              @click.stop="togglePorts(item, $event)"
            >
              …
            </button>
          </template>
        </span>
      </template>
    </p-toolbox-table>
    <p
      v-else-if="tab === 'software'"
      class="empty"
      data-testid="model-software-empty"
    >
      A software model has no field that lists its software in one place. Open
      it in the JSON view to see what it holds.
    </p>

    <div
      v-if="layer.key"
      class="ports-layer"
      :style="{ top: `${layer.top}px`, left: `${layer.left}px` }"
      data-testid="model-server-ports-layer"
      @click.stop
    >
      <p class="ports-layer-title">{{ layer.ports.length }} ports</p>
      <p>{{ layer.ports.join(', ') }}</p>
    </div>
  </div>
</template>

<style scoped lang="postcss">
/* The title uses the Details tab's header (.tab-section-header) so both tabs start at the same place. */
/* A long model name stays on one line and ends in "…"; hovering shows it whole. */
.contents-heading {
  min-width: 0;
  flex: 1;
}
.tab-section-header .contents-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.more {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border: 1px solid #c6c7f5;
  border-radius: 4px;
  background: #fff;
  color: #4b4ddb;
  font-weight: 700;
  line-height: 1.2;
  cursor: pointer;
  &:hover,
  &[aria-expanded='true'] {
    background: #eeeefc;
  }
}
.ports-layer {
  position: fixed;
  z-index: 100;
  width: 260px;
  padding: 8px 10px;
  border: 1px solid #d8dbe4;
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  font-size: 0.8125rem;
  line-height: 1.5;
  word-break: break-word;
}
.ports-layer-title {
  margin-bottom: 4px;
  font-weight: 600;
  color: #374151;
}
.empty {
  padding: 0 1rem 1.5rem;
  font-size: 0.875rem;
  color: #6b7280;
}
</style>
