"use client";

import { useState } from "react";
import { money, number } from "@/lib/format";
import { Field } from "./ui";

export function ProductNumberField({
  name,
  label,
  value,
  onChange,
  min = 0,
  max,
  currency = false,
  readOnly = false,
  hint,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max: number;
  currency?: boolean;
  readOnly?: boolean;
  hint?: string;
}) {
  const [touched, setTouched] = useState(false);
  const format = currency ? money : number;
  const inRange =
    /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max;
  const range = `Masukkan bilangan bulat dari ${format(min)} sampai ${format(max)}.`;
  const error =
    !readOnly && (value !== "" || touched) && !inRange
      ? value === ""
        ? "Kolom ini wajib diisi."
        : range
      : undefined;

  return (
    <Field
      label={label}
      hint={currency && inRange ? `Nominal ${money(Number(value))}` : hint}
      error={error}
    >
      <input
        name={name}
        type="number"
        inputMode="numeric"
        required
        min={min}
        max={max}
        step={1}
        value={value}
        readOnly={readOnly}
        onInvalid={() => setTouched(true)}
        onBlur={() => setTouched(true)}
        onChange={(event) => {
          const input = event.currentTarget;
          input.setCustomValidity(
            input.value !== "" && !/^\d+$/.test(input.value) ? range : "",
          );
          onChange(input.value);
        }}
      />
    </Field>
  );
}
