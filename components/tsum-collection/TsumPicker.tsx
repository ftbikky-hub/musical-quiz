"use client";

import { useState } from "react";
import { type Tsum, searchKey } from "@/lib/tsum-collection/model";
import styles from "./collection.module.css";

export function TsumPicker({ rows, value, onChange, label, required = false }: {
  rows: Tsum[]; value: string; onChange: (value: string) => void; label: string; required?: boolean;
}) {
  const [query, setQuery] = useState("");
  const normalized = searchKey(query);
  const found = rows.filter(row => [row.name, ...row.aliases].some(name => searchKey(name).includes(normalized))).slice(0, 120);
  const selected = rows.find(row => row.id === value);
  if (selected && !found.some(row => row.id === value)) found.unshift(selected);
  return <div className={styles.picker}>
    <label>{label}を検索<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="ツム名・別名" /></label>
    <label>{label}<select value={value} onChange={event => onChange(event.target.value)} required={required}>
      <option value="">選択してください</option>
      {found.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
    </select></label>
  </div>;
}
