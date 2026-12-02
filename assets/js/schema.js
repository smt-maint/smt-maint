/* FOL Maintenance — field labels, help text and list columns.
 *
 * Wording on screen comes from here, so it can be changed without touching the screens.
 * Option lists (machines, sizes, reasons, units, racks…) come from the AppConfig tab in the Google
 * Sheet; the values below are only used before the sheet answers.
 * Sheet column names live in apps-script/Code.gs (TABS). Keep the two in step if you rename a field.
 */
window.FOL_SCHEMA = {
  wafer: {
    source: 'SMT-DA Wafer Adapter tracker format (SMT Wafer Adapter Data, March) — MCM-12, DATACON Evo 2200, MCM MEGA-G',
    fields: {
      machine: { label: 'Machine', help: 'The die attach machine the adapter belongs to. It sets the ID letter: MCM-12 = C, DATACON Evo 2200 = D, MCM MEGA-G = M.' },
      number: { label: 'Wafer Adaptor ID', help: 'Type the number on the adapter only. The machine letter is added for you, so 12 on MCM-12 is saved as C12.' },
      size: { label: 'Size (Inch)', help: 'Wafer size the adapter takes.' },
      type: { label: 'Expanding Type', help: 'How the adapter holds the wafer ring. Choose Others and type it if it is not listed.' },
      condition: { label: 'Condition', help: 'What you found during the physical check.' },
      reasons: { label: 'What is wrong', help: 'Tick everything that applies. These words are added to the remark.' },
      note: { label: 'Additional remarks', help: 'Optional. Added after the automatic remark, for example "Good | spare unit".' },
      recheck: { label: 'Record as a re-check', help: 'This adapter is already checked in this period. Tick to add a new check (for example after repair). The earlier check stays in the history.' }
    },
    conditionHelp: {
      'Good - In Use': 'No damage. Saved with Condition Check "In Use" and remark "Good".',
      'Wear and Tear': 'Damaged ring or body. Saved as "Quarantined" so it can be sent to the vendor.',
      'Under PM': 'Needs PM, such as a missing screw or stopper, or cleaning. Saved as "Under PM".'
    },
    statusStyle: { 'Good - In Use': 'ok', 'Wear and Tear': 'bad', 'Under PM': 'warn', 'Not checked': 'none', 'At vendor': 'info', 'Inactive': 'outline' },
    coverageHelp: 'Expected = active adapters in the adapter list. Checked = adapters with at least one check in the period. Not yet checked = Expected − Checked − adapters at the vendor. The status shown is the latest check in the period.'
  },

  spares: {
    source: 'COMPACTOR PART LISTING - SMT (racks 1–12, levels A–E, boxes 1–4, compartments i–iv)',
    fields: {
      id: { label: 'ID', help: 'Set by the app (P0001…). Links the part to its history.' },
      location: { label: 'Location', help: 'Rack, level, box and compartment. 7D-2 (i) = rack 7, level D, box 2, compartment i.' },
      rack: { label: 'Rack', help: 'Compactor rack number.' },
      level: { label: 'Level', help: 'Shelf level in the rack.' },
      box: { label: 'Box', help: 'Box on that level. Leave blank for items stored across the level.' },
      comp: { label: 'Compartment', help: 'Compartment inside the box, if the box is divided.' },
      model: { label: 'MC Model', help: 'Machine or group the part belongs to, as written in the listing (e.g. MCM 12, ASYMTEK).' },
      desc: { label: 'Description', help: 'Part name as written on the box or in the listing.' },
      pn: { label: 'Part No', help: 'Manufacturer or company part number, if known.' },
      qty: { label: 'Qty', help: 'Counted quantity. Leave blank if the box has not been counted yet.' },
      unit: { label: 'Unit', help: 'Unit of the quantity.' },
      min: { label: 'Reorder At', help: 'Optional. When Qty is at or below this number the part is highlighted for restock.' },
      status: { label: 'Availability', help: 'Stock state shown to the team.' },
      remarks: { label: 'Remarks', help: 'Anything the next person should know.' },
      src: { label: 'Source', help: 'Where the row came from (original Excel sheet and row, or "Added in app").' },
      updatedAt: { label: 'Last Updated', help: '' },
      updatedBy: { label: 'Updated By', help: '' }
    },
    statusStyle: { 'Available': 'ok', 'Low stock': 'warn', 'Out of stock': 'bad', 'On order': 'info', 'Not counted': 'none' }
  },

  // Shown in demo mode only. Clearly marked examples, never written to a real sheet.
  demoParts: [
    { rack: 1, level: 'A', box: 1, comp: 'i', model: 'EXAMPLE MODEL', desc: 'EXAMPLE – timing belt', pn: 'EX-0001', qty: 3, unit: 'Pcs', min: 2, status: 'Available' },
    { rack: 1, level: 'A', box: 2, comp: '', model: 'EXAMPLE MODEL', desc: 'EXAMPLE – vacuum pad', pn: 'EX-0002', qty: 1, unit: 'Pcs', min: 2, status: 'Low stock' },
    { rack: 2, level: 'B', box: 1, comp: 'ii', model: 'EXAMPLE GROUP', desc: 'EXAMPLE – proximity sensor', pn: 'EX-0003', qty: 0, unit: 'Pcs', min: '', status: 'Out of stock' },
    { rack: 3, level: 'C', box: 3, comp: '', model: 'EXAMPLE GROUP', desc: 'EXAMPLE – ejector needle', pn: '', qty: '', unit: '', min: '', status: 'Not counted' },
    { rack: 7, level: 'D', box: 2, comp: 'i', model: 'EXAMPLE MODEL', desc: 'EXAMPLE – stepper motor', pn: 'EX-0005', qty: '', unit: '', min: '', status: 'On order' },
    { rack: 12, level: 'E', box: 4, comp: 'iv', model: 'EXAMPLE GROUP', desc: 'EXAMPLE – fuse 2A', pn: 'EX-0006', qty: 10, unit: 'Pack', min: '', status: 'Available' }
  ]
};
