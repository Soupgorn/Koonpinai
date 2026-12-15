import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand";
import { LoginSubmit } from "@/components/login-submit";
import { signInWithKmitl } from "@/lib/auth/actions";
import { readAuthSettings } from "@/lib/auth/settings";
import "./login.css";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; signedOut?: string }>;
}) {
  const query = await searchParams;
  const configured = !!readAuthSettings();
  const errorMessage = query.error === "AccessDenied"
    ? "Sign-in was not allowed. Please try again or contact support."
    : query.error === "Configuration" || query.error === "SignInFailed"
      ? "Unable to sign in right now. Please try again later."
      : "Sign-in could not be completed. Please try again.";
  return (
    <main id="main" className="auth-page">
      <section className="auth-card" aria-labelledby="login-heading" lang="th">
        <div className="auth-brand"><BrandLogo /></div>
        <h1 id="login-heading">หาเวลาว่างกับเพื่อน</h1>
        <form action={signInWithKmitl}>
          <LoginSubmit configured={configured} />
        </form>
        {query.error ? (
          <p className="auth-feedback" role="alert" lang="en">
            {errorMessage}
          </p>
        ) : !configured ? (
          <p className="auth-feedback" role="status">
            ยังเข้าสู่ระบบไม่ได้ ลองใหม่ภายหลัง
          </p>
        ) : null}
      </section>
    </main>
  );
}
