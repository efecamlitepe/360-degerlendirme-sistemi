import { cn } from "cn";

/**
 * Where the wordmark sits:
 * - `topbar`: the old large top-bar size; the second word shows from `lg` up.
 * - `sidebar`: product name under the "Divizyon" logo in the open desktop menu; small, one
 *   line, both words always shown, letter fill from the menu's text token.
 * - `compact`: only "360°", for the narrow top bars (tablet and phone) where the menu is a rail or hidden.
 */
export type Wordmark360Variant = "topbar" | "sidebar" | "compact";

type Wordmark360Props = {
  className?: string;
  variant?: Wordmark360Variant;
  /**
   * `topbar` variant only: when "Değerlendirme" shows, from `lg` (default) or always (the phone
   * "Diğer" sheet). The `sidebar` variant always shows it, `compact` never.
   */
  subtitle?: "lg" | "always";
};

const VARIANT_CLASSES: Record<Wordmark360Variant, string> = {
  topbar: "text-[28px] leading-[1.35] lg:text-[32px] text-[var(--text-primary)]",
  // Efe (23 Ara): moved from the top bar into the menu under the logo. The letter fill is the
  // menu's text colour (#236: light menu in the light theme, dark in the dark one), read by
  // .wordmark-lava in globals.css.
  sidebar:
    "text-[15px] leading-[1.3] whitespace-nowrap text-[var(--sidebar-foreground)] [--wordmark-fill:var(--sidebar-foreground)]",
  compact: "text-[20px] leading-[1.3] text-[var(--text-primary)]",
};

function subtitleClasses(variant: Exclude<Wordmark360Variant, "compact">, subtitle: "lg" | "always"): string {
  if (variant === "sidebar") return "inline-flex items-baseline";
  return cn("items-baseline", subtitle === "always" ? "inline-flex" : "hidden lg:inline-flex");
}

/**
 * "360° Değerlendirme" brand wordmark built in code (no raster image).
 * Uses the heading font token with animated amber accents matching the Divizyon
 * brand language.
 *
 * REV15: the letters are filled like a lava lamp: soft amber blobs keep drifting
 * inside the glyphs (`wordmark-lava`, background-clip: text, globals.css).
 *
 * The breve, the i dot and the degree ring sit where the font draws them, measured from the line top.
 * So these spans fix their own line height: a `text-[..]` in `className` drops the one above.
 */
export function Wordmark360({ className, variant = "topbar", subtitle = "lg" }: Wordmark360Props) {
  return (
    <span
      role="img"
      aria-label="360° Değerlendirme"
      data-wordmark="360"
      data-wordmark-variant={variant}
      className={cn(
        "wordmark-lava inline-flex shrink-0 items-baseline font-heading pb-[0.08em] font-extrabold tracking-[-0.02em] select-none",
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      <span aria-hidden="true" className="inline-flex items-baseline leading-[1.35]">
        <span>36</span>
        <span className="relative inline-block">
          0
          <span
            data-wordmark-accent="zero"
            className="wordmark-zero-slice pointer-events-none absolute inset-0 text-[var(--accent-default)]"
          >
            0
          </span>
        </span>
        <svg
          viewBox="0 0 12 12"
          fill="none"
          data-wordmark-accent="degree"
          className="wordmark-accent-pulse ml-[0.04em] inline-block h-[0.42em] w-[0.42em] self-start text-[var(--accent-default)]"
          style={{ animationDelay: "0.4s", marginTop: "0.255em" }}
        >
          <circle cx="6" cy="6" r="4" stroke="currentColor" strokeWidth="2.4" />
        </svg>
      </span>

      {variant === "compact" ? null : (
        <span
          aria-hidden="true"
          data-wordmark-subtitle=""
          className={cn("ml-[0.34em]", subtitleClasses(variant, subtitle))}
        >
          <span>De</span>
          <span className="relative inline-block leading-[1.35]">
            g
            <svg
              viewBox="0 0 16 9"
              fill="none"
              data-wordmark-accent="g-breve"
              className="wordmark-accent-pulse pointer-events-none absolute top-[0.262em] left-1/2 h-[0.2em] w-[0.36em] -translate-x-1/2 text-[var(--accent-default)]"
              style={{ animationDelay: "1.2s" }}
            >
              <path
                d="M2.5 2.5C3.4 6.2 5.4 7.2 8 7.2C10.6 7.2 12.6 6.2 13.5 2.5"
                stroke="currentColor"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span>erle</span>
          <span className="relative inline-block">
            n
            <span
              data-wordmark-accent="n"
              className="wordmark-n-feet wordmark-accent-pulse pointer-events-none absolute inset-0 text-[var(--accent-default)]"
              style={{ animationDelay: "2.0s" }}
            >
              n
            </span>
          </span>
          <span>d</span>
          <span className="relative inline-block leading-[1.35]">
            ı
            <span
              data-wordmark-accent="i-dot"
              className="wordmark-accent-pulse pointer-events-none absolute top-[0.307em] left-1/2 h-[0.16em] w-[0.16em] -translate-x-1/2 rounded-full bg-[var(--accent-default)]"
              style={{ animationDelay: "2.8s" }}
            />
          </span>
          <span>rme</span>
        </span>
      )}
    </span>
  );
}
