"use client";
import * as Dialog from "@radix-ui/react-dialog";
import {
  X,
  type LucideIcon,
  LoaderCircle,
  PackageOpen,
  ArrowUpRight,
  CheckCircle2,
} from "lucide-react";
import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useId,
  useRef,
  type ReactNode,
  type ReactElement,
  type RefObject,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
} from "react";
export function Button({
  children,
  variant = "secondary",
  busy,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: string;
  busy?: boolean;
}) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={`button ${variant} ${className}`}
    >
      {busy ? <LoaderCircle size={17} className="spin" /> : null}
      {children}
    </button>
  );
}

export function CompactIconButton({
  label,
  icon: Icon,
  onClick,
  disabled,
}: Pick<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "disabled"> & {
  label: string;
  icon: LucideIcon;
}) {
  return (
    <button
      type="button"
      className="icon-button compact"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}

export function Pagination({
  page,
  pages,
  count,
  onChange,
  disabled = false,
}: {
  page: number;
  pages: number;
  count: number;
  onChange: (page: number) => void;
  disabled?: boolean;
}) {
  return (
    <nav className="pagination" aria-label="Navigasi halaman data">
      <span aria-live="polite">
        Halaman {page} dari {pages} · {count} data
      </span>
      <div className="button-row">
        <Button
          type="button"
          disabled={disabled || page <= 1}
          onClick={() => onChange(page - 1)}
        >
          Sebelumnya
        </Button>
        <Button
          type="button"
          disabled={disabled || page >= pages}
          onClick={() => onChange(page + 1)}
        >
          Berikutnya
        </Button>
      </div>
    </nav>
  );
}
export function DateInput(
  props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">,
) {
  return (
    <input
      {...props}
      type="date"
      onClick={(event) => {
        props.onClick?.(event);
        if (event.defaultPrevented || props.readOnly || props.disabled) return;
        try {
          event.currentTarget.showPicker?.();
        } catch {
          // Embedded browsers can restrict showPicker. Keep native editing available.
        }
      }}
    />
  );
}

export function Field({
  label,
  children,
  hint,
  error,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  function labelControls(nodes: ReactNode): ReactNode {
    return Children.map(nodes, (child) => {
      if (!isValidElement(child)) return child;
      const element = child as ReactElement<Record<string, unknown>>;
      if (
        element.type === DateInput ||
        (typeof element.type === "string" &&
          ["input", "select", "textarea"].includes(element.type))
      ) {
        return cloneElement(element, {
          "aria-labelledby": `${id}-label`,
          "aria-describedby":
            [hint && `${id}-hint`, error && `${id}-error`]
              .filter(Boolean)
              .join(" ") || undefined,
          "aria-invalid": error ? true : undefined,
        });
      }
      return element.props.children
        ? cloneElement(
            element,
            {},
            labelControls(element.props.children as ReactNode),
          )
        : element;
    });
  }
  return (
    <label className="field">
      <span id={`${id}-label`}>{label}</span>
      {labelControls(children)}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
      {error && (
        <small id={`${id}-error`} className="error-text">
          {error}
        </small>
      )}
    </label>
  );
}
type ModalFocus = { opener: HTMLElement | null; dialog: EventTarget | null };
const ModalSequenceContext = createContext<RefObject<ModalFocus> | null>(null);

export function ModalSequence({ children, opener = null }: {
  children: ReactNode;
  opener?: HTMLElement | null;
}) {
  const focus = useRef<ModalFocus>({ opener, dialog: null });
  return (
    <ModalSequenceContext.Provider value={focus}>
      {children}
    </ModalSequenceContext.Provider>
  );
}

export function Modal({
  title,
  actions,
  description,
  children,
  open = true,
  onClose,
  wide = false,
  side = false,
}: {
  title: string;
  actions?: ReactNode;
  description?: string;
  children: ReactNode;
  open?: boolean;
  onClose: () => void;
  wide?: boolean;
  side?: boolean;
}) {
  const localFocus = useRef<ModalFocus>({ opener: null, dialog: null });
  const sequence = useContext(ModalSequenceContext);
  const focus = sequence ?? localFocus;
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content
          className={`modal-content glass ${wide ? "modal-wide" : ""} ${side ? "modal-sidebar" : ""}`}
          onOpenAutoFocus={(event) => {
            if (!sequence || !focus.current.opener?.isConnected) {
              const active = document.activeElement;
              focus.current.opener =
                active instanceof HTMLElement && active !== document.body
                  ? active
                  : null;
            }
            focus.current.dialog = event.currentTarget;
          }}
          onCloseAutoFocus={(event) => {
            // Radix dispatches the old dialog's close event after its replacement mounts.
            if (focus.current.dialog !== event.currentTarget) {
              event.preventDefault();
            } else if (focus.current.opener?.isConnected) {
              event.preventDefault();
              focus.current.opener.focus();
            }
          }}
        >
          <div className="modal-heading">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Description className={description ? "" : "sr-only"}>
                {description ?? "Lengkapi informasi berikut."}
              </Dialog.Description>
            </div>
            {actions}
            <Dialog.Close className="icon-button" aria-label="Tutup dialog">
              <X size={20} />
            </Dialog.Close>
          </div>
          <div className="modal-body">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Empty({
  title = "Belum ada data",
  text = "Data akan tampil setelah Anda menambahkannya.",
  action,
}: {
  title?: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <PackageOpen size={32} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={`badge ${tone}`}>
      <span className="status-dot" />
      {children}
    </span>
  );
}
export function Kpi({
  label,
  value,
  caption,
  icon,
  children,
  onClick,
}: {
  label: string;
  value: ReactNode;
  caption?: string;
  icon: ReactNode;
  children?: ReactNode;
  onClick?: () => void;
}) {
  return (
    <article className="kpi glass">
      <div className="kpi-label">
        <span>{label}</span>
        <span className="kpi-icon">{icon}</span>
      </div>
      <div className="kpi-value">{value}</div>
      {caption && <p className="kpi-caption">{caption}</p>}
      {children}
      {onClick && (
        <button
          onClick={onClick}
          className="kpi-link icon-button"
          aria-label={`Lihat ${label}`}
        >
          <ArrowUpRight size={16} />
        </button>
      )}
    </article>
  );
}
export function FormError({ error }: { error: string }) {
  return error ? (
    <div role="alert" className="form-error">
      {error}
    </div>
  ) : null;
}
export function Success({ title, text }: { title: string; text: string }) {
  return (
    <div className="success-state">
      <div className="success-icon">
        <CheckCircle2 size={34} />
      </div>
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}
