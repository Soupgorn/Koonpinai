"use client";

import { useRef, type ComponentProps } from "react";
import { Search, X } from "lucide-react";
import { Button } from "./button";
import { Input } from "./input";

type SearchInputProps = ComponentProps<"input"> & { onClear?: () => void };

export function SearchInput({ onClear, disabled, readOnly, ...props }: SearchInputProps) {
  const field = useRef<HTMLInputElement>(null);

  return (
    <div className="search">
      <Search aria-hidden="true" size={19} />
      <Input {...props} ref={field} disabled={disabled} readOnly={readOnly} />
      {onClear && props.value !== "" && !disabled && !readOnly && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Clear search"
          onClick={() => {
            onClear();
            field.current?.focus();
          }}
        >
          <X aria-hidden="true" size={16} />
        </Button>
      )}
    </div>
  );
}
