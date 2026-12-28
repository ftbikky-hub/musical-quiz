begin;
select pg_catalog.pg_advisory_xact_lock(158492111, 1);

-- Keep the originally published value for provenance. A later, different
-- disagreement from this source remains eligible for normal review.
update tsum_private.source_records as t
set proofs = (
  select jsonb_agg(case
    when p.value ->> 'source' = 'reviewed-release-date'
      and p.value ->> 'url' = 'https://xn--bdka7fb.jp/161320.html'
      and p.value ->> 'date' = '2024-01-04'
      then p.value || '{"rejectedDebut":{"url":"https://xn--bdka7fb.jp/161335.html","date":"2023-01-04"}}'::jsonb
    else p.value end order by p.pos)
  from jsonb_array_elements(t.proofs) with ordinality as p(value, pos)
)
from tsum_private.master m
where m.id = t.id and m.name = 'カラフルミッキー＆フレンズ〈セット〉' and m.release_date = date '2024-01-04'
  and exists (select 1 from jsonb_array_elements(t.proofs) p
    where p ->> 'source' = 'reviewed-release-date' and p ->> 'url' = 'https://xn--bdka7fb.jp/161320.html'
      and p ->> 'date' = '2024-01-04');

commit;
