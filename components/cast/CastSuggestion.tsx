"use client";
import { useEffect, useState } from "react";
export function CastSuggestion({
  field,
  label,
  initial,
}: {
  field: string;
  label: string;
  initial: string;
}) {
  const [input, setInput] = useState(initial),
    [options, setOptions] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    if (!input.trim()) return;
    const timer = setTimeout(async () => {
      try {
        const url =
          "/cast/weekly/suggest?" + new URLSearchParams({ field, q: input });
        const response = await fetch(url, { signal: controller.signal });
        if (response.ok) setOptions(await response.json());
      } catch {
        /* The search form also works without suggestions. */
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [input, field]);
  return (
    <label>
      {label}
      <input
        name={field}
        maxLength={100}
        list={"names-" + field}
        value={input}
        onChange={(e) => {
          setInput(e.target.value);
          setOptions([]);
        }}
      />
      <datalist id={"names-" + field}>
        {options.map((v) => (
          <option value={v} key={v} />
        ))}
      </datalist>
    </label>
  );
}
