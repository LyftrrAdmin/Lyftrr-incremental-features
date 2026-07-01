import type { CSSProperties, MouseEventHandler } from "react";
import { Spinner } from "./icons";

interface SubmitButtonProps {
  onClick: MouseEventHandler<HTMLButtonElement>;
  disabled: boolean;
  loading: boolean;
  label: string;
  loadingLabel: string;
  className?: string;
  style?: CSSProperties;
}

const BASE_CLASS =
  "w-full h-[46px] xl:h-[50px] rounded-[10px] border-none font-outfit font-medium text-[16px] text-white transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2";

export function SubmitButton({ onClick, disabled, loading, label, loadingLabel, className, style }: SubmitButtonProps) {
  return (
    <button onClick={onClick} disabled={disabled} className={`${BASE_CLASS} ${className ?? ""}`} style={style}>
      {loading && <Spinner />}
      {loading ? loadingLabel : label}
    </button>
  );
}
