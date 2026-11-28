"use client";

import {
  useId,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  motion,
  Target,
  TargetAndTransition,
  useAnimationControls,
  useReducedMotion,
  type Variants,
} from "framer-motion";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  Mail,
} from "lucide-react";

export type LoginValues = { email: string; password: string };

type Props = {
  /** Resolve on success, throw/reject on bad credentials. */
  onSubmit: (values: LoginValues) => Promise<void>;
  /** Called after the success animation finishes (e.g. router.push("/")). */
  onSuccess?: () => void;
};

type Status = "idle" | "loading" | "success";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const EASE_SLIDE = [0.65, 0, 0.35, 1] as const;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const LINES = ["WITCH-", "WOOFIE"] as const;

const SEGMENTS = [
  { color: "bg-lime", width: "38%", delay: 0 },
  { color: "bg-pink", width: "7%", delay: 0.1 },
  { color: "bg-blue", width: "4%", delay: 0.2 },
] as const;

const stagger = (delay: number): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: delay } },
});

const rise: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT } },
};

export function LoginScreen({ onSubmit, onSuccess }: Props) {
  const reduce = useReducedMotion();
  const shake = useAnimationControls();
  const errorId = useId();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);

  const initial = reduce ? "show" : "hidden";

  function fail(message: string) {
    setError(message);
    if (!reduce)
      shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.4 } });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status !== "idle") return;

    if (!email.trim() || !password) {
      fail("Enter your email and password.");
      return;
    }

    setError(null);
    setStatus("loading");
    try {
      await onSubmit({ email: email.trim(), password });
      setStatus("success");
      await wait(reduce ? 150 : 700);
      onSuccess?.();
    } catch (cause) {
      setStatus("idle");
      fail(
        cause instanceof Error
          ? cause.message
          : "Could not sign in. Please try again.",
      );
    }
  }

  return (
    <div className="login-screen relative isolate min-h-dvh overflow-hidden bg-background font-sans text-on-dark">
      <Backdrop />

      {/* On success the whole screen scales up and fades into the next page */}
      <motion.div
        animate={
          status === "success" && !reduce
            ? { opacity: 0, scale: 1.04 }
            : { opacity: 1, scale: 1 }
        }
        transition={{ duration: 0.6, ease: EASE_OUT }}
        className="relative mx-auto flex min-h-dvh w-full max-w-[1120px] flex-col justify-center gap-10 px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] lg:grid lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-16 lg:px-10"
      >
        {/* Brand block: mirrors the loading screen */}
        <section className="flex w-fit flex-col items-start">
          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="grid size-[52px] place-items-center rounded-[16px] bg-lime"
          >
            <svg
              viewBox="0 0 32 32"
              fill="none"
              aria-hidden="true"
              className="size-8"
            >
              <motion.path
                d="M8.5 16.5 l5 5 10-11.5"
                stroke="rgb(var(--color-ink))"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={
                  reduce ? false : ({ pathLength: 0 } as unknown as Target)
                }
                animate={{ pathLength: 1 } as unknown as TargetAndTransition}
                transition={{ duration: 0.45, delay: 0.3, ease: EASE_OUT }}
              />
            </svg>
          </motion.div>

          <h1 className="mt-5 font-display text-[clamp(3.5rem,17vw,9rem)] font-extrabold uppercase leading-[0.88] tracking-tighter lg:text-[clamp(5rem,9vw,9rem)]">
            <span className="sr-only">Witch-Woofie</span>
            <span aria-hidden="true">
              {LINES.map((line, n) => (
                <span key={line} className="block overflow-hidden">
                  <motion.span
                    className="block"
                    initial={
                      reduce ? { opacity: 0 } : { y: "105%", opacity: 0 }
                    }
                    animate={{ y: "0%", opacity: 1 }}
                    transition={{
                      duration: 0.7,
                      delay: 0.15 + n * 0.09,
                      ease: EASE_OUT,
                    }}
                  >
                    {line}
                    {n === LINES.length - 1 && (
                      <span className="ml-[0.05em] inline-block size-[0.14em] bg-lime" />
                    )}
                  </motion.span>
                </span>
              ))}
            </span>
          </h1>

          <motion.p
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.6, ease: EASE_OUT }}
            className="mt-5 text-2xs font-semibold uppercase tracking-[0.2em] text-on-dark-muted"
          >
            Plan it together. Get it done.
          </motion.p>
        </section>

        {/* Form */}
        <section className="w-full max-w-[440px] lg:justify-self-end">
          <motion.form
            onSubmit={handleSubmit}
            noValidate
            variants={stagger(0.55)}
            initial={initial}
            animate="show"
            className="flex flex-col gap-5"
          >
            <motion.div variants={rise}>
              <h2 className="font-display text-4xl font-extrabold uppercase leading-none tracking-tight">
                Sign in
              </h2>
              <p className="mt-2 text-sm text-on-dark-muted">
                Welcome back. Your workspace is ready.
              </p>
            </motion.div>

            <motion.div animate={shake} className="flex flex-col gap-4">
              <motion.div variants={rise}>
                <Field
                  label="Email"
                  icon={<Mail size={20} strokeWidth={2} />}
                  invalid={!!error}
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-describedby={error ? errorId : undefined}
                />
              </motion.div>

              <motion.div variants={rise}>
                <Field
                  label="Password"
                  icon={<Lock size={20} strokeWidth={2} />}
                  invalid={!!error}
                  type={showPassword ? "text" : "password"}
                  name="password"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby={error ? errorId : undefined}
                  trailing={
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                      className="flex size-12 items-center justify-center rounded-xl text-on-dark-muted transition-colors hover:text-on-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {showPassword ? (
                        <Eye size={18} strokeWidth={2} />
                      ) : (
                        <EyeOff size={18} strokeWidth={2} />
                      )}
                    </button>
                  }
                />
              </motion.div>
            </motion.div>

            <AnimatePresence initial={false}>
              {error && (
                <motion.p
                  id={errorId}
                  role="alert"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden text-sm font-semibold text-destructive"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>

            <motion.div variants={rise} className="flex flex-col gap-3">
              <motion.button
                type="submit"
                disabled={status !== "idle"}
                whileTap={reduce ? undefined : { scale: 0.98 }}
                className="group flex h-16 w-full items-center justify-center rounded-md bg-lime font-display text-xl font-extrabold uppercase tracking-wide text-ink transition-[filter,box-shadow] hover:brightness-105 hover:shadow-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={status}
                    initial={reduce ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.18 }}
                    className="flex items-center gap-3"
                  >
                    {status === "idle" && (
                      <>
                        Sign in
                        <ArrowRight
                          size={22}
                          strokeWidth={2.6}
                          className="transition-transform group-hover:translate-x-1"
                        />
                      </>
                    )}
                    {status === "loading" && (
                      <>
                        <motion.span
                          animate={reduce ? undefined : { rotate: 360 }}
                          transition={{
                            duration: 0.9,
                            repeat: Infinity,
                            ease: "linear",
                          }}
                          className="flex"
                        >
                          <LoaderCircle size={22} strokeWidth={2.6} />
                        </motion.span>
                        Signing in
                      </>
                    )}
                    {status === "success" && (
                      <>
                        Signed in <Check size={22} strokeWidth={3} />
                      </>
                    )}
                  </motion.span>
                </AnimatePresence>
              </motion.button>

              {/* Same lime / pink / blue sweep as the loader; sweeps only while signing in */}
              <div
                aria-hidden="true"
                className="relative h-[3px] w-full overflow-hidden rounded-full bg-foreground/10"
              >
                {status === "idle" || reduce ? (
                  <div className="absolute inset-y-0 left-0 w-[38%] rounded-full bg-lime" />
                ) : (
                  SEGMENTS.map((s) => (
                    <motion.div
                      key={s.color}
                      initial={{ x: "-45%" }}
                      animate={{ x: "105%" }}
                      transition={{
                        duration: 1.8,
                        delay: s.delay,
                        repeat: Infinity,
                        ease: EASE_SLIDE,
                      }}
                      className="absolute inset-0"
                    >
                      <div
                        className={`h-full rounded-full ${s.color}`}
                        style={{ width: s.width }}
                      />
                    </motion.div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.form>

          <motion.p
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.2, duration: 0.6 }}
            className="mt-8 flex items-center gap-2 text-2xs font-semibold uppercase tracking-[0.2em] text-on-dark-muted"
          >
            <Lock size={14} strokeWidth={2.2} aria-hidden="true" />
            Invite-only. Your login is created for you.
          </motion.p>
        </section>
      </motion.div>
    </div>
  );
}

/* ---------- pieces ---------- */

type FieldProps = {
  label: string;
  icon: ReactNode;
  trailing?: ReactNode;
  invalid?: boolean;
} & InputHTMLAttributes<HTMLInputElement>;

function Field({ label, icon, trailing, invalid, ...input }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-2xs font-semibold uppercase tracking-[0.2em] text-on-dark-muted"
      >
        {label}
      </label>
      <div
        className={`group flex h-16 items-center gap-3 rounded-md border bg-surface pl-4 transition-[border-color,box-shadow] duration-200 ${
          trailing ? "pr-2" : "pr-4"
        } ${
          invalid
            ? "border-danger"
            : "border-glass-border/10 focus-within:border-lime focus-within:shadow-[0_0_0_3px_rgb(var(--color-lime)_/_0.18)]"
        }`}
      >
        <span className="text-on-dark-muted transition-colors group-focus-within:text-on-dark">
          {icon}
        </span>
        <input
          {...input}
          id={id}
          aria-invalid={invalid || undefined}
          className="min-w-0 flex-1 bg-transparent text-base text-on-dark outline-none placeholder:text-subtle-text"
        />
        {trailing}
      </div>
    </div>
  );
}

/** Quiet backdrop: a faint lime glow and a thin tri-colour edge, no cartoon shapes. */
function Backdrop() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-40 -top-40 -z-10 size-[520px] rounded-full bg-[radial-gradient(circle,rgb(var(--color-lime)_/_0.10),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-48 -left-32 -z-10 size-[460px] rounded-full bg-[radial-gradient(circle,rgb(var(--color-blue)_/_0.07),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 -z-10 flex h-1"
      >
        <span className="h-full w-[38%] bg-lime" />
        <span className="h-full w-[7%] bg-pink" />
        <span className="h-full w-[4%] bg-blue" />
      </div>
    </>
  );
}
