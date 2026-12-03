import { planImport } from './import-plan.mjs';

// Preserves the original complete object, including nested milestones and custom fields.
export function makeDocuments(files) {
  const { report } = planImport(files);
  if (!report.readyForMapping) throw Error('Legacy validation failed');
  const docs = [{ collection:'config', document_id:'config', body:files['config.json'] }];
  const seen = new Set(['config/config']);
  for (const [source, records] of Object.entries(files)) {
    const collection = /^goals\/[^/]+\.json$/.test(source) ? 'goals' : source.replace(/\.json$/, '');
    if (!['goals','ideas','resources','decisions','reviews'].includes(collection)) continue;
    for (const body of records) {
      if (typeof body?.id !== 'string' || !body.id.trim()) throw Error('Missing document ID');
      const key = `${collection}/${body.id}`;
      if (seen.has(key)) throw Error('Duplicate document ID');
      seen.add(key);
      docs.push({collection,document_id:body.id,body});
    }
  }
  return docs;
}

export function hydrateDocuments(rows) {
  const out = {config:null,goals:[],ideas:[],resources:[],decisions:[],reviews:[]};
  for (const row of rows) {
    if (row.archived) continue;
    if (row.collection === 'config' && row.document_id === 'config') out.config=row.body;
    else if (Array.isArray(out[row.collection])) out[row.collection].push(row.body);
  }
  if (!out.config) throw Error('Workspace configuration is missing');
  return out;
}
