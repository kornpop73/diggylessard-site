import SongDownload from "./song-download";
import { notFound } from "next/navigation";
import Link from "next/link";
import { validToken } from "@/lib/nfc-core";
import { storageDescription, tagStatus } from "@/lib/nfc-db";
import { fanGoogle } from "@/lib/nfc-fan-google";
import ContactForm from "./contact-form";
import GoogleClaim from "./google-claim";
import styles from "../nfc.module.css";

export const dynamic = "force-dynamic";

const GOOGLE_MESSAGES: Record<string, string> = {
  cancelled: "Google sign-in was cancelled. Nothing was saved.",
  failed: "Google sign-in wasn’t completed. Nothing was saved; please try again.",
  unverified: "Google didn’t confirm a verified email for that account. Try another account or sign up with your email.",
  taken: "This tag was already claimed. Nothing was changed.",
  unavailable: "This tag can’t accept a new signup right now. Nothing was saved.",
};

export default async function TagPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ google?: string; claimed?: string }> }) {
  const { token } = await params;
  if (!validToken(token)) notFound();
  const query = await searchParams;
  let status;
  try { status = await tagStatus(token); } catch { status = "unavailable"; }
  const entitled = status === "submitted";
  const googleMessage = query.google ? GOOGLE_MESSAGES[query.google] : undefined;
  const storage = storageDescription();
  const google = Boolean(fanGoogle());
  return <div className={entitled ? styles.downloadPreview : undefined}>
    <h1>You made it.</h1>
    {googleMessage && <p role="alert">{googleMessage}</p>}
    {entitled ? <>{query.claimed === "1" && <p role="status">You’re on the list. Your Google details have been saved for Diggy’s team.</p>}<SongDownload token={token} /></> :
      status === "new" ? <><p>Stay in touch with Diggy.</p>{google ? <>
        <GoogleClaim token={token} storage={storage} />
        <details className={styles.altSignup}><summary>Sign up with your email instead</summary><ContactForm token={token} storage={storage} /></details>
      </> : <ContactForm token={token} storage={storage} />}</> :
      status === "inactive" ? <p>This tag is inactive. Please contact Diggy’s team.</p> :
      status === "unregistered" ? <p>Your NFC link works. This tag is not ready for signup yet; ask Diggy’s team to register its existing link.</p> :
      <p>Signup is temporarily unavailable. Please try again later.</p>}
    {!entitled && <Link className={styles.actionButton} href="/">Visit Diggy’s website</Link>}
  </div>;
}
