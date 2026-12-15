<script setup lang="ts">
import {
  PPaneLayout,
  PFieldGroup,
  PTextInput,
  PTextarea,
  PToggleButton,
  PButton,
} from '@cloudforet-test/mirinae';
import { computed, onMounted, reactive, watch } from 'vue';
import {
  useGetCspInfo,
  useListSourceGroupRegions,
} from '@/entities/sourceService/api';
import RegionSelect from '@/entities/provider/ui/RegionSelect.vue';
import {
  ICspCredentialField,
  ICspSourceGroupEdit,
} from '@/entities/sourceService/model/types';

/**
 * The region, zone and credential of an existing CSP-type source group, for the edit
 * modal. cm-honeybee (PUT /source_group/{sgId}) takes a new region on its own and checks
 * it with the stored credential; a new credential replaces the stored one as a whole, so
 * every required key is asked for again and the optional keys are given both or neither.
 *
 * Emits the fields to add to the update request: an empty object when nothing changed,
 * or null while the input cannot be sent.
 */
interface IProps {
  sgId: string;
  provider: string;
  regionName?: string;
}
const props = withDefaults(defineProps<IProps>(), { regionName: '' });

const emit = defineEmits<{
  (e: 'update:value', value: ICspSourceGroupEdit | null): void;
}>();

const resRegions = useListSourceGroupRegions(null);
const resCspInfo = useGetCspInfo(null);

function splitRegion(value: string) {
  const i = value.indexOf('/');
  return i < 0
    ? { region: value.trim(), zone: '' }
    : { region: value.slice(0, i).trim(), zone: value.slice(i + 1).trim() };
}
const stored = splitRegion(props.regionName);

const state = reactive({
  region: stored.region,
  zone: stored.zone,
  regions: null as { name: string; label: string }[] | null,
  zonesByRegion: {} as Record<string, string[]>,
  regionKeys: [] as string[],
  regionError: '',
  replaceCredential: false,
  fields: [] as ICspCredentialField[],
  values: {} as Record<string, string>,
  specError: '',
});

// Until the account's regions are read, the stored region is the only choice, so the
// picker shows it instead of dropping it as unknown.
const regionOptions = computed(
  () =>
    state.regions ??
    (stored.region ? [{ name: stored.region, label: stored.region }] : []),
);
const zoneItems = computed(() => {
  const zones = state.zonesByRegion[state.region];
  if (zones) return zones.map(z => ({ name: z, label: z }));
  return state.region === stored.region && stored.zone
    ? [{ name: stored.zone, label: stored.zone }]
    : [];
});
// Required when cm-honeybee says this CSP takes a zone and there is one to pick. A zone
// stored for a CSP that does not take one is still shown, so it can be cleared.
const zoneRequired = computed(
  () =>
    state.regionKeys.some(k => k.toLowerCase() === 'zone') &&
    zoneItems.value.length > 0,
);
const showZone = computed(() => !!stored.zone || zoneRequired.value);

const requiredFields = computed(() => state.fields.filter(f => !f.optional));
const optionalFields = computed(() => state.fields.filter(f => f.optional));
const filled = (key: string) => !!state.values[key]?.trim();
const requiredFilled = computed(
  () =>
    !!requiredFields.value.length &&
    requiredFields.value.every(f => filled(f.key)),
);
const optionalPartial = computed(() => {
  const n = optionalFields.value.filter(f => filled(f.key)).length;
  return n > 0 && n < optionalFields.value.length;
});

onMounted(async () => {
  try {
    const { data } = await resCspInfo.execute({
      pathParams: { name: props.provider },
    });
    const info = data.responseData;
    state.fields = info?.credentials ?? [];
    // Replace the object: keys added to a reactive object later are not observed.
    state.values = Object.fromEntries(state.fields.map(f => [f.key, '']));
    state.regionKeys = info?.region_keys ?? [];
  } catch (e) {
    state.specError =
      (e as any)?.errorMsg?.value ??
      `Could not load the credential fields for ${props.provider}.`;
  }
});

async function handleLoadRegions() {
  state.regionError = '';
  try {
    const { data } = await resRegions.execute({
      pathParams: { sgId: props.sgId },
    });
    const regions = data.responseData?.regions ?? [];
    state.zonesByRegion = Object.fromEntries(
      regions.map(r => [r.name, r.zones ?? []]),
    );
    state.regions = regions.map(r => ({
      name: r.name,
      label:
        r.display_name && r.display_name !== r.name
          ? `${r.name} (${r.display_name})`
          : r.name,
    }));
  } catch (e) {
    state.regions = null;
    state.regionError =
      (e as any)?.errorMsg?.value ??
      `Could not read the regions of ${props.provider} with the stored credential.`;
  }
}

// A zone belongs to one region, so another region starts without one.
watch(
  () => state.region,
  (region, previous) => {
    if (previous !== undefined && region !== previous) state.zone = '';
  },
);

const newRegionName = computed(() =>
  state.zone ? `${state.region}/${state.zone}` : state.region,
);

const value = computed<ICspSourceGroupEdit | null>(() => {
  if (!state.region) return null;
  if (zoneRequired.value && !state.zone) return null;
  const out: ICspSourceGroupEdit = {};
  if (newRegionName.value !== props.regionName.trim())
    out.region_name = newRegionName.value;
  if (state.replaceCredential) {
    if (!requiredFilled.value || optionalPartial.value) return null;
    out.credential = state.fields
      .filter(f => filled(f.key))
      .map(f => ({ key: f.key, value: state.values[f.key] }));
    // cm-honeybee checks a new credential against the region, so it needs one.
    out.region_name = newRegionName.value;
  }
  return out;
});

watch(value, v => emit('update:value', v), { immediate: true });

function isMultiline(key: string) {
  return key.toLowerCase().includes('private_key');
}
</script>

<template>
  <p-pane-layout class="layout" data-testid="csp-source-edit">
    <p class="field-note">
      Provider: <b>{{ provider }}</b
      >. The provider cannot be changed.
    </p>
    <p-field-group label="Region" required>
      <div class="region-row">
        <region-select
          v-model="state.region"
          :provider="provider"
          :options="regionOptions"
          :loading="resRegions.isLoading.value"
          :error="state.regionError"
          testid="csp-source-edit-region"
        />
        <p-button
          style-type="secondary"
          size="sm"
          :loading="resRegions.isLoading.value"
          :disabled="resRegions.isLoading.value"
          data-testid="csp-source-edit-load-regions"
          @click="handleLoadRegions"
        >
          Load Regions
        </p-button>
      </div>
    </p-field-group>

    <p-field-group v-if="showZone" label="Zone" :required="zoneRequired">
      <region-select
        v-model="state.zone"
        :provider="provider"
        :options="zoneItems"
        testid="csp-source-edit-zone"
      />
      <div class="zone-row">
        <p class="field-note" data-testid="csp-source-edit-zone-note">
          {{
            zoneRequired
              ? 'This provider needs a zone to look up resources.'
              : 'This provider does not use a zone; clear it to save the region alone.'
          }}
          It is saved with the region as region/zone.
        </p>
        <p-button
          v-if="state.zone && !zoneRequired"
          style-type="tertiary"
          size="sm"
          data-testid="csp-source-edit-zone-clear"
          @click="state.zone = ''"
        >
          Clear Zone
        </p-button>
      </div>
    </p-field-group>

    <div class="toggle-row">
      <p-toggle-button
        :value="state.replaceCredential"
        data-testid="csp-source-edit-replace-credential"
        @update:value="v => (state.replaceCredential = v)"
      />
      <span>Replace the credential</span>
    </div>
    <p class="field-note" data-testid="csp-source-edit-credential-note">
      The stored credential is not shown. To change it, enter every key again:
      the new credential replaces the stored one as a whole.
    </p>
    <p
      v-if="state.specError"
      class="field-note error"
      data-testid="csp-source-edit-spec-error"
    >
      {{ state.specError }}
    </p>

    <template v-if="state.replaceCredential">
      <p-field-group
        v-for="field in requiredFields"
        :key="field.key"
        :label="field.key"
        :help-text="field.description"
        required
      >
        <p-textarea
          v-if="isMultiline(field.key)"
          v-model="state.values[field.key]"
          :placeholder="field.example"
          :data-testid="`csp-source-edit-credential-${field.key}`"
        />
        <p-text-input
          v-else
          v-model="state.values[field.key]"
          type="password"
          :placeholder="field.example"
          :data-testid="`csp-source-edit-credential-${field.key}`"
        />
      </p-field-group>
      <template v-if="optionalFields.length">
        <p class="field-note">
          Enter both
          {{ optionalFields.map(f => f.key).join(' and ') }} to read buckets, or
          leave both empty.
        </p>
        <p-field-group
          v-for="field in optionalFields"
          :key="field.key"
          :label="field.key"
          :help-text="field.description"
        >
          <p-text-input
            v-model="state.values[field.key]"
            type="password"
            :placeholder="field.example"
            :invalid="optionalPartial && !filled(field.key)"
            data-optional="true"
            :data-testid="`csp-source-edit-credential-${field.key}`"
          />
        </p-field-group>
        <p
          v-if="optionalPartial"
          class="field-note error"
          data-testid="csp-source-edit-optional-error"
        >
          Enter both {{ optionalFields.map(f => f.key).join(' and ') }}, or
          leave both empty.
        </p>
      </template>
    </template>
  </p-pane-layout>
</template>

<style scoped lang="postcss">
.layout {
  padding: 1rem;
}
.field-note {
  font-size: 0.875rem;
  color: #6b7280;
  margin-bottom: 0.5rem;
}
.field-note.error {
  color: #dc2626;
}
.region-row {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}
.region-row > :first-child {
  flex: 1;
}
.zone-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.25rem;
}
.toggle-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.5rem 0;
}
</style>
