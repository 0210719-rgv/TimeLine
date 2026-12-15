begin;
create function public.save_timeline_move(w uuid, documents jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare item jsonb;
begin
  if jsonb_array_length(documents) is distinct from 2 or
     documents->0->>'id' is not distinct from documents->1->>'id' then
    raise exception 'Two different goals are required';
  end if;
  for item in select value from jsonb_array_elements(documents) order by value->>'id' loop
    if coalesce((item->>'revision')::bigint,0)<1 then raise exception 'Missing goal revision'; end if;
    perform public.save_timeline_document(w,'goals',item->>'id',item->'body',(item->>'revision')::bigint,false);
  end loop;
end $$;
revoke all on function public.save_timeline_move(uuid,jsonb) from public,anon;
grant execute on function public.save_timeline_move(uuid,jsonb) to authenticated;
commit;
