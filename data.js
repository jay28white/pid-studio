/* Reference data. Mirrors pid_tool/data/*.yaml. STARTER VALUES: the responsible engineer must verify every
   number, standard and vendor before relying on them. Edit here (or in the Library tab) to suit your projects. */

const TYPES = {
  pump:            { name: 'Pump', prefix: 'P', cat: 'equipment', vc: 'pump', rot: true,
                     subtypes: ['booster', 'inline', 'transfer', 'bore'],
                     req: ['subtype', 'pump_type', 'duty_flow_ls', 'duty_head_m', 'drive', 'standby', 'casing_material', 'vendor'] },
  check_valve:     { name: 'Check / non-return valve', prefix: 'NRV', cat: 'valve', vc: 'valve', rot: true,
                     styles: ['swing', 'dual_plate', 'nozzle', 'tilting_disc', 'ball', 'other'],
                     req: ['dn', 'style', 'body_material', 'pressure_class', 'vendor'] },
  control_valve:   { name: 'Control valve', prefix: 'CV', cat: 'valve', vc: 'valve', rot: true,
                     req: ['dn', 'cv_function', 'actuation', 'fail_position', 'body_material', 'pressure_class', 'vendor'] },
  isolation_valve: { name: 'Isolation valve', prefix: 'IV', cat: 'valve', vc: 'valve', rot: true,
                     styles: ['butterfly', 'gate_resilient_seat', 'knife_gate', 'ball', 'plug', 'other'],
                     req: ['dn', 'style', 'actuation', 'body_material', 'pressure_class', 'vendor'] },
  air_valve:       { name: 'Air valve', prefix: 'AV', cat: 'valve', vc: 'valve', rot: true,
                     styles: ['single_orifice', 'double_orifice_kinetic', 'triple_function', 'anti_surge', 'other'],
                     req: ['dn', 'style', 'body_material', 'pressure_class', 'vendor'] },
  scour_valve:     { name: 'Scour valve', prefix: 'SV', cat: 'valve', vc: 'valve', rot: true,
                     styles: ['gate', 'butterfly', 'ball', 'plug', 'other'],
                     req: ['dn', 'style', 'actuation', 'body_material', 'pressure_class', 'discharge_to'] },
  relief_valve:    { name: 'Pressure relief valve (spring loaded)', prefix: 'PRV', cat: 'valve', vc: 'valve', rot: true,
                     styles: ['spring_loaded', 'pilot_operated', 'other'],
                     req: ['dn', 'style', 'body_material', 'pressure_class'] },
  bladder_vessel:  { name: 'Bladder surge vessel (gas charged)', prefix: 'BV', cat: 'equipment', rot: true, req: ['pressure_class'] },
  flowmeter:       { name: 'Flowmeter', prefix: 'FT', cat: 'instrument', vc: 'instrument', rot: true,
                     req: ['dn', 'meter_type', 'signal', 'vendor'] },
  tee:             { name: 'T-piece', prefix: 'TE', cat: 'fitting', rot: false, req: [] },
  bend:            { name: '90 degree bend', prefix: 'B', cat: 'fitting', rot: false, req: [] },
  tank:            { name: 'Tank (storage tank / turkey\'s nest)', prefix: 'TK', cat: 'equipment', rot: false, added: true, req: ['volume_kl', 'tank_material'] },
  terminal:        { name: 'Boundary / terminal point', prefix: 'X', cat: 'boundary', rot: true, added: true, req: ['kind'] },
};
const INLINE = new Set(['check_valve', 'isolation_valve', 'control_valve', 'flowmeter', 'bend']);
const VALVES = new Set(['check_valve', 'isolation_valve', 'control_valve', 'air_valve', 'scour_valve', 'relief_valve']);
const LINE_REQ = ['fluid', 'material', 'dn', 'pressure_class', 'length_m', 'flow_ls', 'op_pressure_kpag', 'design_pressure_kpag', 'design_temp_c', 'installation'];

// choices: array | 'fluids' | 'materials' | 'bodyMat' | 'subtypes' | 'styles' | 'vendors'
const ATTRS = {
  fluid:                { label: 'Fluid', prompt: 'Which fluid is in this line?', choices: 'fluids' },
  material:             { label: 'Pipe material', prompt: 'Pipe material?', choices: 'materials' },
  dn:                   { label: 'DN (mm)', prompt: 'Nominal size DN (mm)?', type: 'num', choices: [50, 80, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 750, 900] },
  pressure_class:       { label: 'PN (bar)', prompt: 'Pressure class PN (bar)?', type: 'num', choices: [6.3, 10, 12.5, 16, 21, 25, 35] },
  length_m:             { label: 'Length (m)', prompt: 'Pipe length (m)?', type: 'num' },
  flow_ls:              { get label() { return 'Flow (' + fL() + ')'; }, get prompt() { return 'Design flow (' + fL() + ')?'; }, type: 'num', unit: 'flow' },
  op_pressure_kpag:     { label: 'Op. pressure (kPa g)', prompt: 'Maximum operating pressure (kPa g)?', type: 'num' },
  design_pressure_kpag: { label: 'Design pressure (kPa g)', prompt: 'Design pressure (kPa g), including pump shut-off and surge allowance?', type: 'num' },
  design_temp_c:        { label: 'Design temp (°C)', prompt: 'Design temperature (°C)? Above-ground in WA: consider solar gain.', type: 'num' },
  installation:         { label: 'Installation', prompt: 'Installation?', choices: ['above_ground', 'buried', 'in_structure', 'submerged'] },
  subtype:              { label: 'Sub-type', prompt: 'Sub-type?', choices: 'subtypes' },
  style:                { label: 'Style', prompt: 'Valve style?', choices: 'styles' },
  pump_type:            { label: 'Pump type', prompt: 'Pump type?', choices: ['submersible', 'vertical_turbine', 'end_suction', 'split_case', 'multistage', 'slurry', 'other'] },
  duty_flow_ls:         { get label() { return 'Duty flow (' + fL() + ')'; }, get prompt() { return 'Pump duty flow (' + fL() + ')?'; }, type: 'num', unit: 'flow' },
  duty_head_m:          { label: 'Duty head (m)', prompt: 'Pump duty head (m TDH)?', type: 'num' },
  drive:                { label: 'Drive', prompt: 'Drive?', choices: ['electric_dol', 'electric_vsd', 'diesel', 'solar_vsd', 'other'] },
  standby:              { label: 'Standby', prompt: 'Duty / standby arrangement?', choices: ['none', '1+1', '2+1', 'other'] },
  casing_material:      { label: 'Wetted material', prompt: 'Pump wetted / casing material?', choices: 'bodyMat' },
  body_material:        { label: 'Body material', prompt: 'Body material / coating?', choices: 'bodyMat' },
  actuation:            { label: 'Actuation', prompt: 'Actuation?', choices: ['manual_handwheel', 'manual_gearbox', 'electric', 'pneumatic', 'hydraulic_pilot', 'self_acting'] },
  fail_position:        { label: 'Fail position', prompt: 'Fail position?', choices: ['fail_open', 'fail_closed', 'fail_last'] },
  cv_function:          { label: 'Control function', prompt: 'Control valve function?', choices: ['pressure_reducing', 'pressure_sustaining', 'flow_control', 'level_control', 'modulating_isolation'] },
  cv_series:            { label: 'Valve make / series', prompt: 'Valve make and series?', choices: ['bermad_720', 'bermad_720pd', 'bermad_723', 'bermad_730', 'bermad_727', 'bermad_770', 'actuated_ball_vee', 'actuated_butterfly', 'actuated_globe', 'generic_globe'] },
  cv_set:               { label: 'Pressure set point (m H2O)', prompt: 'Pressure set point (m H2O)?', type: 'num' },
  cv_set_flow:          { get label() { return 'Flow set point (' + fL() + ')'; }, get prompt() { return 'Flow set point (' + fL() + ')?'; }, type: 'num', unit: 'flow' },
  fail_time_s:          { label: 'Fail stroke time (s)', prompt: 'Seconds to reach the fail position?', type: 'num' },
  cv_kv:                { label: 'Kv override (m3/h per bar^0.5)', prompt: 'Kv from the catalogue?', type: 'num' },
  meter_type:           { label: 'Meter type', prompt: 'Flowmeter type?', choices: ['electromagnetic', 'ultrasonic_inline', 'ultrasonic_clamp_on', 'insertion', 'mechanical_woltman', 'other'] },
  signal:               { label: 'Signal', prompt: 'Output signal?', choices: ['4-20mA', 'pulse', 'modbus', 'hart', 'none'] },
  discharge_to:         { label: 'Discharge to', prompt: 'Where does the scour discharge to?' },
  volume_kl:            { label: 'Volume (kL)', prompt: 'Tank working volume (kL)?', type: 'num' },
  tank_kind:            { label: 'Tank type', prompt: 'Storage tank or turkey\'s nest?', choices: ['storage_tank', 'turkeys_nest'] },
  tank_material:        { label: 'Tank material', prompt: 'Tank material?', choices: ['steel_epoxy_lined', 'concrete', 'hdpe', 'GRP', 'turkeys_nest_lined', 'other'] },
  kind:                 { label: 'Boundary kind', prompt: 'Boundary kind?', choices: ['source', 'sink', 'tie_in', 'drain', 'atmosphere'] },
  vendor:               { label: 'Vendor', prompt: 'Vendor / manufacturer?', choices: 'vendors' },
  model:                { label: 'Model / part no.', prompt: 'Vendor model / part number?' },
};
// shown in the item form but not asked for by default
const OPTIONAL = {
  pump: ['power_kw', 'model'], check_valve: ['model'], control_valve: ['model'], isolation_valve: ['model'],
  air_valve: ['model'], scour_valve: ['model'], relief_valve: ['model'], flowmeter: ['model'],
};
ATTRS.power_kw = { label: 'Power (kW)', type: 'num' };
// hydraulic inputs (optional, used by the Hydraulics tab; blanks fall back to listed assumptions)
Object.assign(ATTRS, {
  elev_m:           { label: 'Elevation (m RL)', type: 'num' },
  base_elev_m:      { label: 'Tank floor (m RL)', type: 'num' },
  init_level_m:     { label: 'Start water level (m above floor)', type: 'num' },
  min_level_m:      { label: 'Low level / pump cut-off (m above floor)', type: 'num' },
  max_level_m:      { label: 'High level / tank height (m above floor)', type: 'num' },
  shutoff_head_m:   { label: 'Shut-off head (m)', type: 'num' },
  efficiency_pct:   { label: 'Pump efficiency (%)', type: 'num' },
  speed_rpm:        { label: 'Speed (rpm)', type: 'num' },
  inertia_kgm2:     { label: 'Rotating inertia (kg m2)', type: 'num' },
  speed_pct:        { label: 'Running speed (% of rated)', type: 'num' },
  suction_level_m:  { label: 'Suction water level (m RL)', type: 'num' },
  closure_delay_s:  { label: 'Closing delay after flow reverses (s)', type: 'num' },
  closing_time_s:   { label: 'Closing time (s)', type: 'num' },
  k_open:           { label: 'Loss coefficient K (open)', type: 'num' },
});
Object.keys(OPTIONAL).forEach(k => OPTIONAL[k].push('elev_m'));
OPTIONAL.pump.push('speed_pct', 'suction_level_m', 'shutoff_head_m', 'efficiency_pct', 'speed_rpm', 'inertia_kgm2');
Object.assign(ATTRS, { air_in_mm: { label: 'Air inflow orifice (mm)', type: 'num' }, air_out_mm: { label: 'Air outflow orifice (mm)', type: 'num' } });
OPTIONAL.air_valve.push('air_in_mm', 'air_out_mm');
Object.assign(ATTRS, { set_kpa: { label: 'Set (opening) pressure (kPa g)', type: 'num' }, relief_dn_mm: { label: 'Relief orifice diameter (mm)', type: 'num' } });
OPTIONAL.relief_valve.push('set_kpa', 'relief_dn_mm');
Object.assign(ATTRS, { vessel_vol_m3: { label: 'Vessel total volume (m3)', type: 'num' }, precharge_kpa: { label: 'Gas pre-charge (kPa g)', type: 'num' } });
OPTIONAL.bladder_vessel = ['model', 'elev_m', 'vessel_vol_m3', 'precharge_kpa'];
OPTIONAL.check_valve.push('closure_delay_s', 'k_open'); OPTIONAL.isolation_valve.push('closing_time_s', 'k_open'); OPTIONAL.control_valve.push('fail_time_s', 'cv_series', 'cv_set', 'cv_set_flow', 'cv_kv', 'k_open'); OPTIONAL.flowmeter.push('k_open');
OPTIONAL.tank = ['tank_kind', 'base_elev_m', 'init_level_m', 'min_level_m', 'max_level_m']; OPTIONAL.terminal = ['elev_m']; OPTIONAL.tee = ['elev_m']; OPTIONAL.bend = ['elev_m'];

const REF = {
  climate: { ambientMax: 50, ambientMin: 0 },
  criteria: { vMin: 0.6, vMax: 2.5, vTarget: [1.0, 2.0], flowTol: 0.02, wastage: 0.05 },
  fluidPresets: {
    potable:          { name: 'Potable water',            salinity: 'fresh',       solids: 'none',     sg: 1.0 },
    raw_fresh:        { name: 'Raw / fresh water',        salinity: 'fresh',       solids: 'low',      sg: 1.0 },
    brackish_bore:    { name: 'Brackish bore water',      salinity: 'brackish',    solids: 'low',      sg: 1.0 },
    saline_bore:      { name: 'Saline bore water',        salinity: 'saline',      solids: 'low',      sg: 1.0 },
    hypersaline_bore: { name: 'Hypersaline bore water',   salinity: 'hypersaline', solids: 'low',      sg: 1.1 },
    seawater:         { name: 'Seawater',                 salinity: 'saline',      solids: 'low',      sg: 1.025 },
    sewer:            { name: 'Sewer / wastewater',       salinity: 'fresh',       solids: 'high',     sg: 1.0 },
    process_water:    { name: 'Process / recycled water', salinity: 'brackish',    solids: 'variable', sg: 1.0 },
    dewatering:       { name: 'Mine dewatering water',    salinity: 'saline',      solids: 'variable', sg: 1.0 },
  },
  // salinity suitability by material. derate = apply manufacturer derating above this temp (°C).
  materials: {
    'PE100':               { kind: 'polymer',   sal: ['ok', 'ok', 'ok', 'ok'],          uv: false, derate: 20,  hw: 140 },
    'PVC-U':               { kind: 'polymer',   sal: ['ok', 'ok', 'ok', 'ok'],          uv: true,  derate: 20,  hw: 140 },
    'PVC-M':               { kind: 'polymer',   sal: ['ok', 'ok', 'ok', 'ok'],          uv: true,  derate: 20,  hw: 140 },
    'PVC-O':               { kind: 'polymer',   sal: ['ok', 'ok', 'ok', 'ok'],          uv: true,  derate: 20,  hw: 140 },
    'GRP':                 { kind: 'composite', sal: ['ok', 'ok', 'ok', 'ok'],          uv: false, derate: 40,  hw: 140 },
    'MSCL':                { kind: 'steel',     sal: ['ok', 'caution', 'caution', 'poor'], uv: false, derate: 60, hw: 120 },
    'steel_epoxy_lined':   { kind: 'steel',     sal: ['ok', 'ok', 'caution', 'caution'], uv: false, derate: 60, hw: 130 },
    'carbon_steel_unlined':{ kind: 'steel',     sal: ['caution', 'poor', 'poor', 'poor'], uv: false, derate: 100, hw: 100 },
    'DICL':                { kind: 'iron',      sal: ['ok', 'caution', 'caution', 'poor'], uv: false, derate: 60, hw: 130 },
    'SS316':               { kind: 'stainless', sal: ['ok', 'ok', 'caution', 'poor'],   uv: false, derate: 200, hw: 140 },
    'duplex':              { kind: 'stainless', sal: ['ok', 'ok', 'ok', 'caution'],     uv: false, derate: 200, hw: 140 },
    'super_duplex':        { kind: 'stainless', sal: ['ok', 'ok', 'ok', 'ok'],          uv: false, derate: 200, hw: 140 },
  },
  salIndex: { fresh: 0, brackish: 1, saline: 2, hypersaline: 3 },
  bodyMaterials: ['ductile_iron_epoxy', 'cast_iron', 'carbon_steel', '316ss', 'duplex', 'super_duplex', 'bronze', 'rubber_lined', 'other'],
  vendors: {
    pump: ['Grundfos', 'KSB', 'Sulzer', 'Xylem (Flygt / Lowara)', 'Weir Minerals', 'Franklin Electric'],
    valve: ['AVK', 'Bermad', 'Cla-Val', 'VAG', 'Tyco', 'Weir Minerals'],
    instrument: ['Endress+Hauser', 'Krohne', 'Siemens', 'ABB'],
  },
  standardsToVerify: ['AS 4087 (flanges, waterworks)', 'AS 2129 (flanges)', 'AS/NZS 4158 (valve coatings)', 'AS/NZS 4130 (PE pipe)', 'AS 4041 (pressure piping)'],
};
const STD_DN = [50, 80, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 750, 800, 900, 1000, 1200];

// Example model (deliberately faulty so the checks have something to find). Marked EXAMPLE in the UI.
/* A tank is one element type with two symbols: the upright storage tank and the turkey's nest (open-top lined earth storage). */
function tkKind(e) { return e && e.tank_kind ? e.tank_kind : (e && /turkey|nest|trapez/i.test(`${e.note || ''} ${e.looks_like || ''} ${e.tank_material || ''}`) ? 'turkeys_nest' : 'storage_tank'); }
function exampleModel() {
  return {
    project: { name: 'Bore field to ROM tank (EXAMPLE)', drawing_no: 'PID-001', revision: 'A', site: 'Example site, Goldfields WA' },
    defaults: { fluid: 'F1', material: 'PE100', pressure_class: 16, installation: 'above_ground', design_temp_c: 50 },
    fluids: { F1: { preset: 'hypersaline_bore', name: 'Hypersaline bore water', temp_c: 38 } },
    elements: [
      { id: 'P-101', type: 'pump', subtype: 'bore', pump_type: 'submersible', duty_flow_ls: 25, duty_head_m: 120, drive: 'electric_vsd', standby: 'none', casing_material: 'super_duplex' },
      { id: 'NRV-101', type: 'check_valve', dn: 150, style: 'dual_plate', body_material: 'duplex', pressure_class: 16 },
      { id: 'IV-101', type: 'isolation_valve', dn: 150, style: 'butterfly', actuation: 'manual_gearbox', body_material: 'duplex', pressure_class: 16 },
      { id: 'FT-101', type: 'flowmeter', dn: 150, meter_type: 'electromagnetic', signal: '4-20mA' },
      { id: 'TE-101', type: 'tee' },
      { id: 'AV-101', type: 'air_valve', dn: 50, style: 'triple_function', body_material: 'duplex', pressure_class: 16 },
      { id: 'TE-102', type: 'tee' },
      { id: 'SV-101', type: 'scour_valve', dn: 80, style: 'gate', actuation: 'manual_handwheel', body_material: 'duplex', pressure_class: 16, discharge_to: 'lined evaporation sump' },
      { id: 'X-101', type: 'terminal', kind: 'drain' },
      { id: 'IV-103', type: 'isolation_valve', dn: 150, style: 'butterfly', actuation: 'manual_gearbox', body_material: 'duplex', pressure_class: 16 },
      { id: 'CV-101', type: 'control_valve', dn: 150, cv_function: 'pressure_sustaining', actuation: 'hydraulic_pilot', body_material: 'duplex', pressure_class: 16 },
      { id: 'B-101', type: 'bend', turn: 'down' },
      { id: 'TK-101', type: 'tank', volume_kl: 500 },
    ],
    lines: [
      { id: 'L-001', from: 'P-101', to: 'NRV-101', dn: 150, length_m: 15, flow_ls: 25, op_pressure_kpag: 1100, design_pressure_kpag: 1400 },
      { id: 'L-002', from: 'NRV-101', to: 'IV-101', dn: 150, length_m: 2, flow_ls: 25, op_pressure_kpag: 1100, design_pressure_kpag: 1400 },
      { id: 'L-003', from: 'IV-101', to: 'FT-101', dn: 150, length_m: 6, flow_ls: 25, op_pressure_kpag: 1100, design_pressure_kpag: 1400 },
      { id: 'L-004', from: 'FT-101', to: 'TE-101', dn: 150, length_m: 4, flow_ls: 25, op_pressure_kpag: 1090, design_pressure_kpag: 1400 },
      { id: 'L-005', from: 'TE-101', to: 'TE-102', dn: 150, length_m: 800, flow_ls: 25, op_pressure_kpag: 900, design_pressure_kpag: 1400 },
      { id: 'L-006', from: 'TE-101', to: 'AV-101', dn: 50, length_m: 1, flow_ls: 0, op_pressure_kpag: 1090, design_pressure_kpag: 1400 },
      { id: 'L-007', from: 'TE-102', to: 'IV-103', dn: 150, length_m: 3, flow_ls: 25, op_pressure_kpag: 900, design_pressure_kpag: 1400 },
      { id: 'L-008', from: 'TE-102', to: 'SV-101', dn: 80, length_m: 1, flow_ls: 0, op_pressure_kpag: 900, design_pressure_kpag: 1400 },
      { id: 'L-009', from: 'SV-101', to: 'X-101', dn: 80, length_m: 5, flow_ls: 0, op_pressure_kpag: 0, design_pressure_kpag: 1400 },
      { id: 'L-010', from: 'IV-103', to: 'CV-101', dn: 150, length_m: 2, flow_ls: 25, op_pressure_kpag: 900, design_pressure_kpag: 1400 },
      { id: 'L-011', from: 'CV-101', to: 'B-101', dn: 100, length_m: 12, flow_ls: 22, op_pressure_kpag: 200, design_pressure_kpag: 1400 },
      { id: 'L-012', from: 'B-101', to: 'TK-101', dn: 100, length_m: 30, flow_ls: 22, op_pressure_kpag: 100, design_pressure_kpag: 1400, material: 'carbon_steel_unlined', installation: 'buried' },
    ],
  };
}


/* ---- Flow unit (L/s or m3/h). Everything is stored and calculated in L/s; only what is shown or typed is converted. ---- */
function flowUnit() { return (typeof S !== 'undefined' && S && S.sys && S.sys.flow_unit === 'm3h') ? 'm3h' : 'ls'; }
function fL() { return flowUnit() === 'm3h' ? 'm³/h' : 'L/s'; }
function fv(q) { const x = +q; return (q === null || q === undefined || q === '' || !isFinite(x)) ? q : (flowUnit() === 'm3h' ? x * 3.6 : x); }   // L/s -> shown unit
function fin(x) { const v = +x; return (x === '' || x === null || x === undefined || !isFinite(v)) ? x : (flowUnit() === 'm3h' ? v / 3.6 : v); }   // typed unit -> L/s
function fr(q, d = 1) { const v = fv(q); return (v === null || v === undefined || v === '' || !isFinite(+v)) ? '' : (+v).toFixed(d); }   // shown number, fixed decimals
function fe(q) { const v = fv(q); return (v === '' || v === null || v === undefined || !isFinite(+v)) ? '' : +(+v).toFixed(4); }   // shown number for an input box
function fq(q, d = 1) { const t = fr(q, d); return t === '' ? '' : `${t} ${fL()}`; }
