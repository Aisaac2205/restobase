import { Switch } from "@/shared/ui/switch";

export interface RuleToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function RuleToggleRow({
  id,
  label,
  description,
  checked,
  disabled,
  onCheckedChange,
}: RuleToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="space-y-0.5">
        <label
          htmlFor={id}
          className="cursor-pointer text-sm font-medium text-text-primary"
        >
          {label}
        </label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
}
