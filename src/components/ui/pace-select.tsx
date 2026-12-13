import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const blankOption = "__pace_blank_option__";

export function PaceSelect({
  label,
  value,
  options,
  onChange,
  placeholder,
  className,
  disabled,
  required,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange(value: string): void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const hasBlank = options.some((option) => option.value === "");
  return (
    <Select
      value={!value && hasBlank ? blankOption : value}
      onValueChange={(next) => onChange(next === blankOption ? "" : next)}
      disabled={disabled ?? false}
      required={required ?? false}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value || blankOption}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
