import {readSource} from './import-plan.mjs';
import {makeDocuments} from './documents.mjs';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const literal = s => `'${s.replaceAll("'", "''")}'`;
export function makeImportSql(rows, workspace) {
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(workspace))throw Error('Explicit workspace UUID required');
  if(!rows.length)throw Error('No documents to import');
  const json=JSON.stringify(rows), hex=Buffer.from(json,'utf8').toString('hex');
  return `begin;
create temporary table import_rows on commit drop as select * from jsonb_to_recordset(convert_from(decode('${hex}','hex'),'UTF8')::jsonb) as r(collection text,document_id text,body jsonb);
do $$ begin
  if not exists(select 1 from public.workspaces where id=${literal(workspace)}::uuid) then raise exception 'Workspace does not exist'; end if;
  if exists(select 1 from import_rows i join public.timeline_documents d on d.workspace_id=${literal(workspace)}::uuid and d.collection=i.collection and d.document_id=i.document_id where d.body is distinct from i.body or d.archived) then raise exception 'Conflict with existing data; import aborted'; end if;
end $$;
with inserted as (
  insert into public.timeline_documents(workspace_id,collection,document_id,body) select ${literal(workspace)}::uuid,collection,document_id,body from import_rows on conflict do nothing returning *
) insert into public.timeline_document_history(workspace_id,collection,document_id,revision,body,archived,actor_id) select workspace_id,collection,document_id,revision,body,archived,null from inserted;
do $$ begin if (select count(*) from import_rows i join public.timeline_documents d on d.workspace_id=${literal(workspace)}::uuid and d.collection=i.collection and d.document_id=i.document_id and d.body=i.body and not d.archived) <> ${rows.length} then raise exception 'Import count mismatch'; end if; end $$;
commit;
`;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){try{const [source,workspace,dest]=process.argv.slice(2);if(!source||!workspace||!dest)throw Error('Usage: node import-sql.mjs <data-directory> <workspace-uuid> <new-private-file.sql>');const rows=makeDocuments(await readSource(source));await writeFile(resolve(dest),makeImportSql(rows,workspace),{flag:'wx',mode:0o600});console.log(`Prepared ${rows.length} documents; private SQL file created. No database changes made.`);}catch(e){console.error(e.message);process.exitCode=1;}}
