import React, { useState } from "react";
import { Phone, Lock, Eye, EyeOff, ShieldCheck, ArrowRight, Shield, LogIn, QrCode } from "lucide-react";
import type { AuthState, GothwadSsoUser } from "../../types";
import { buildSsoSignInUrl } from "../../lib/bansifySso";
import { ACCOUNTS_WEB_ORIGIN } from "../../config/brand";
import { generateQrDataUrl } from "../../lib/qrCode";

interface AuthWizardProps {
  state: AuthState;
  onPhoneSubmit: (phone: string) => void;
  onStartQrAuth?: () => void;
  onCancelQrAuth?: () => void;
  onOtpSubmit: (code: string) => void;
  onPasswordSubmit: (password: string) => void;
  ssoUser?: GothwadSsoUser | null;
  onSignOutSso?: () => void;
}

export function AuthWizard({
  state,
  onPhoneSubmit,
  onStartQrAuth,
  onCancelQrAuth,
  onOtpSubmit,
  onPasswordSubmit,
  ssoUser,
  onSignOutSso,
}: AuthWizardProps) {
  const [phone, setPhone] = useState(state.phone || "+91 ");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState("");

  const handlePhoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phone.replace(/[\s()-]/g, "");

    if (!cleaned.startsWith("+")) {
      setLocalError("Phone number must include country code (e.g. +91XXXXXXXXXX)");
      return;
    }
    if (!/^\+\d{9,15}$/.test(cleaned)) {
      setLocalError("Please enter a valid phone number");
      return;
    }

    setLocalError("");
    onPhoneSubmit(cleaned);
  };

  const handleOtpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().replace(/\D/g, "");
    if (cleanCode.length !== 5) {
      setLocalError("Please enter the 5-digit verification code sent to Telegram");
      return;
    }

    setLocalError("");
    onOtpSubmit(cleanCode);
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setLocalError("Please enter your 2-Step Verification cloud password");
      return;
    }

    setLocalError("");
    onPasswordSubmit(password);
  };

  const errorMessage = state.error || localError;
  const isQrStep = state.step === "qr";
  const isPhoneStep = state.step !== "otp" && state.step !== "password" && !isQrStep;
  const qrDataUrl = isQrStep && state.qrLoginUrl ? generateQrDataUrl(state.qrLoginUrl) : null;

  const buttonDisabled = isPhoneStep
    ? state.loading || !phone.trim() || phone.replace(/[\s()-]/g, "").length <= 3
    : state.step === "otp"
      ? state.loading || code.trim().length !== 5
      : state.loading || !password.trim();

  return (
    <div className="min-h-screen h-full overflow-y-auto bg-[var(--bansify-surface)] text-[var(--bansify-on-surface)] flex flex-col items-center justify-center relative font-sans transition-colors duration-300 selection:bg-[var(--bansify-primary)]/30 selection:text-white">
      <div className="fixed inset-0 overflow-hidden pointer-events-none select-none">
        <div className="absolute -top-32 -left-32 w-80 h-80 rounded-full blur-[100px] bg-[var(--bansify-primary)]/15" />
        <div className="absolute -bottom-32 -right-32 w-80 h-80 rounded-full blur-[100px] bg-[var(--bansify-primary)]/10 dark:bg-indigo-600/10" />
      </div>

      <div className="w-full px-5 sm:px-8 pt-10 sm:pt-12 pb-16 z-10 flex flex-col items-center min-h-full relative max-w-md mx-auto my-auto animate-fade-in">
        <div className="w-full bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)] rounded-2xl p-6 text-center flex flex-col items-center justify-center mb-5 shadow-sm dark:shadow-xl dark:shadow-black/20 transition-colors">
          <div className="w-16 h-16 bg-[var(--bansify-surface-container-low)] rounded-2xl shadow-inner flex items-center justify-center border border-[var(--bansify-outline-variant)] p-0 overflow-hidden mb-3.5 group transition-transform hover:scale-105">
            <img
              src="/icon-512-maskable.png"
              alt="Bansify Drive Logo"
              className="w-full h-full object-cover scale-105"
              onError={(e) => {
                const target = e.currentTarget as HTMLImageElement;
                if (!target.src.includes("favicon.ico")) {
                  target.src = "/favicon.ico";
                }
              }}
            />
          </div>
          <h2 className="text-[26px] font-black text-[var(--bansify-on-surface)] tracking-tight mb-1">
            Bansify Drive
          </h2>
          <p className="text-[var(--bansify-on-surface-variant)] text-xs leading-relaxed max-w-[290px] mx-auto font-medium">
            {state.step === "otp"
              ? "Enter the 5-digit verification code sent to your Telegram app."
              : state.step === "password"
                ? "Two-Step Verification (2FA) is enabled. Enter your cloud password."
                : ssoUser
                  ? "One-time Cloud Vault activation: link your Telegram MTProto engine to your Bansify Account."
                  : "Encrypted cloud storage powered by your Telegram account, signed in with your Bansify Account."}
          </p>

          {ssoUser ? (
            <div className="mt-4 w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[var(--bansify-primary)]/10 border border-[var(--bansify-primary)]/25 text-left">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[var(--bansify-on-surface)] truncate">
                  {ssoUser.name || ssoUser.email}
                </p>
                <p className="text-[10px] text-[var(--bansify-primary)] font-medium truncate">
                  {ssoUser.email} • Encrypted D1 Vault Ready
                </p>
              </div>
              {onSignOutSso && (
                <button
                  type="button"
                  onClick={onSignOutSso}
                  className="text-[10px] font-bold text-[var(--bansify-on-surface-variant)] hover:text-[var(--bansify-error)] px-2 py-1 rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  Switch SSO
                </button>
              )}
            </div>
          ) : (
            <a
              href={buildSsoSignInUrl(undefined, { choose: true })}
              className="mt-4 w-full py-2.5 px-4 rounded-xl bg-[var(--bansify-primary)]/10 hover:bg-[var(--bansify-primary)]/20 border border-[var(--bansify-primary)]/30 text-[var(--bansify-primary)] text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <LogIn size={14} />
              <span>Sign in with Bansify Account (SSO)</span>
            </a>
          )}
        </div>

        <div className="w-full bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)] rounded-2xl p-6 shadow-sm dark:shadow-xl dark:shadow-black/20 transition-colors">
          {isPhoneStep && (
            <form id="authForm" onSubmit={handlePhoneSubmit}>
              <div className="relative group">
                <Phone
                  size={16}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--bansify-on-surface-variant)] group-focus-within:text-[var(--bansify-primary)] transition-colors"
                />
                <input
                  type="tel"
                  placeholder="98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  onFocus={(e) => {
                    const el = e.currentTarget;
                    el.setSelectionRange(el.value.length, el.value.length);
                  }}
                  className="w-full pl-12 pr-5 py-3.5 bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--bansify-primary)]/20 focus:border-[var(--bansify-primary)] transition-all placeholder:text-[var(--bansify-outline)] text-[var(--bansify-on-surface)]"
                  autoFocus
                  required
                />
              </div>
            </form>
          )}

          {state.step === "otp" && (
            <form id="authForm" onSubmit={handleOtpSubmit} className="space-y-4">
              <div className="bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] rounded-xl p-3 flex items-center justify-between text-xs transition-colors">
                <div className="flex items-center gap-2 text-[var(--bansify-on-surface)] font-mono">
                  <Phone size={14} className="text-[var(--bansify-primary)]" />
                  <span>{phone || state.phone}</span>
                </div>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20">
                  Code Sent
                </span>
              </div>

              <div className="relative group">
                <ShieldCheck
                  size={16}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--bansify-on-surface-variant)] group-focus-within:text-[var(--bansify-primary)] transition-colors"
                />
                <input
                  type="text"
                  placeholder="5-digit Telegram Code"
                  maxLength={5}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full pl-12 pr-5 py-3.5 bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] rounded-xl text-base tracking-[0.25em] font-mono focus:outline-none focus:ring-2 focus:ring-[var(--bansify-primary)]/20 focus:border-[var(--bansify-primary)] transition-all placeholder:text-[var(--bansify-outline)] placeholder:tracking-normal placeholder:font-sans text-[var(--bansify-on-surface)] text-center sm:text-left"
                  autoFocus
                  required
                />
              </div>

              <p className="text-[11px] text-[var(--bansify-on-surface-variant)] text-center leading-relaxed">
                Check your active Telegram app on your phone or desktop for the login code.
              </p>
            </form>
          )}

          {state.step === "password" && (
            <form id="authForm" onSubmit={handlePasswordSubmit} className="space-y-4">
              <div className="relative group">
                <Lock
                  size={16}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--bansify-on-surface-variant)] group-focus-within:text-[var(--bansify-primary)] transition-colors"
                />
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter 2FA Cloud Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-12 pr-12 py-3.5 bg-[var(--bansify-surface-container-lowest)] border border-[var(--bansify-outline-variant)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--bansify-primary)]/20 focus:border-[var(--bansify-primary)] transition-all placeholder:text-[var(--bansify-outline)] text-[var(--bansify-on-surface)]"
                  autoFocus
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--bansify-on-surface-variant)] hover:text-[var(--bansify-on-surface)] transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <p className="text-[11px] text-[var(--bansify-on-surface-variant)] text-center leading-relaxed">
                This Telegram account is protected by an additional cloud password.
              </p>
            </form>
          )}

          {isQrStep && (
            <div className="flex flex-col items-center gap-3 text-center">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Telegram QR Login" className="w-48 h-48 rounded-2xl bg-white p-2 border border-[var(--bansify-outline-variant)]/40" />
              ) : (
                <div className="w-48 h-48 rounded-2xl bg-[var(--bansify-surface-container-low)] flex items-center justify-center text-xs text-[var(--bansify-on-surface-variant)]">
                  Generating QR code...
                </div>
              )}
              <p className="text-xs text-[var(--bansify-on-surface-variant)] leading-relaxed">
                Open Telegram on your phone &rarr; <strong>Settings &rarr; Devices &rarr; Link Desktop Device</strong> and scan.
              </p>
              {onCancelQrAuth && (
                <button type="button" onClick={onCancelQrAuth} className="text-xs font-semibold text-[var(--bansify-primary)] hover:underline cursor-pointer">
                  Use phone number instead
                </button>
              )}
            </div>
          )}
        </div>

        {errorMessage && (
          <div className="mt-4 w-full text-red-500 text-xs font-semibold text-center bg-red-500/10 py-2.5 px-4 rounded-xl border border-red-500/20 leading-relaxed">
            {errorMessage}
          </div>
        )}

        {!isQrStep && (
          <button
            type="submit"
            form="authForm"
            disabled={buttonDisabled}
            className="w-full bg-[var(--bansify-primary)] hover:bg-[var(--bansify-primary-container)] text-white text-sm font-bold py-3.5 rounded-xl transition-all disabled:opacity-50 active:scale-[0.98] shadow-md shadow-[var(--bansify-primary)]/25 mt-4 cursor-pointer flex items-center justify-center gap-2"
          >
            {state.loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>
                  {state.step === "otp"
                    ? "Verifying Code..."
                    : state.step === "password"
                      ? "Unlocking Drive..."
                      : "Sending Code..."}
                </span>
              </>
            ) : (
              <>
                <span>{ssoUser ? "Activate Cloud Vault" : "Next"}</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        )}

        {isPhoneStep && onStartQrAuth && (
          <button
            type="button"
            onClick={onStartQrAuth}
            className="mt-2.5 w-full py-2.5 rounded-xl border border-[var(--bansify-outline-variant)] bg-[var(--bansify-surface-container)] hover:bg-[var(--bansify-surface-container-high)] text-xs font-semibold text-[var(--bansify-on-surface)] flex items-center justify-center gap-2 cursor-pointer transition-all"
          >
            <QrCode size={15} />
            <span>Sign in with Telegram QR Code</span>
          </button>
        )}

        <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-[var(--bansify-on-surface-variant)] select-none">
          <Shield size={14} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
          <span>End-to-End Encrypted via Telegram MTProto & AES-256-GCM D1 Vault</span>
        </div>

        <div className="w-full bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)] rounded-2xl p-5 text-center flex flex-col items-center justify-center mt-5 shadow-sm select-none gap-3.5 transition-colors">
          <p className="text-[10px] text-[var(--bansify-on-surface-variant)] leading-relaxed max-w-[280px] mx-auto">
            By using <span className="font-bold text-[var(--bansify-primary)]">Bansify Drive</span>, you agree to our{" "}
            <a
              href={`${ACCOUNTS_WEB_ORIGIN}/terms`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[var(--bansify-primary)] hover:underline cursor-pointer"
            >
              Terms of Service
            </a>{" "}
            &{" "}
            <a
              href={`${ACCOUNTS_WEB_ORIGIN}/privacy`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[var(--bansify-primary)] hover:underline cursor-pointer"
            >
              Privacy Policy
            </a>.
          </p>
          <div className="w-full h-[1px] bg-[var(--bansify-outline-variant)]" />
          <div className="text-center max-w-[280px] mx-auto">
            <span className="text-[10px] font-semibold text-[var(--bansify-on-surface-variant)]/80 block leading-relaxed">
              <span className="font-bold text-[var(--bansify-primary)]">Bansify Drive</span> is proudly developed and managed by{" "}
              <a
                href="https://bansify.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[var(--bansify-primary)] hover:underline cursor-pointer decoration-[var(--bansify-primary)] decoration-2"
              >
                Bansify Technologies
              </a>{" "}
              for sovereign, self-reliant digital infrastructure. If you have any concerns, please{" "}
              <a
                href="mailto:support@bansify.com"
                className="font-bold text-[var(--bansify-primary)] hover:underline cursor-pointer decoration-[var(--bansify-primary)] decoration-2"
              >
                contact us
              </a>.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
