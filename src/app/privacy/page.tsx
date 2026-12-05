import type { Metadata } from "next";
import Link from "next/link";
import styles from "./privacy.module.css";

export const metadata: Metadata = { title: "Privacy | Diggy Lessard", description: "How Diggy Lessard’s website uses fan signup and administrator sign-in information." };

export default function PrivacyPage() {
  return <main className={styles.page}>
    <h1>Privacy</h1>
    <p>Updated December 5, 2026</p>
    <p>This notice covers Diggy Lessard’s website, NFC fan signup, song downloads, and Diggy Dash administration.</p>
    <h2>Fan information</h2>
    <p>When you sign up through an NFC link, we save your name, email address, optional Instagram handle, the signup date, the linked tag identifier, and the disclosure shown with your signup. If you sign up with Google, we also save that your email was verified by Google and your Google account identifier. These details help Diggy’s team manage its fan list and provide the song download. Approved administrators can also add or correct fan records manually. A manually added record does not itself record consent to receive email updates.</p>
    <p>The signup form asks you to agree to email updates about Diggy’s music and upcoming shows. The website currently sends no signup, invitation, or marketing emails automatically. To ask the team to stop using your contact details for updates, contact the address below.</p>
    <h2>Google fan sign-up</h2>
    <p>You can sign up through an NFC link with Google instead of typing your details. Google then shares your name, email address, email verification status, and a stable Google account identifier; we save those with the tag’s fan record, along with your optional Instagram handle and the update disclosure. Only Google accounts with a verified email can sign up this way. We do not keep Google access tokens or a fan sign-in session: a short-lived cookie, lasting at most ten minutes, ties the Google sign-in to the tag you started from and is cleared when you return. Fan Google sign-up is separate from administrator sign-in and never grants dashboard access. It requests only basic identity scopes: email, profile, and OpenID. Signing up by typing your name and email remains available.</p>
    <h2>Google administrator sign-in</h2>
    <p>Administrators sign in to Diggy Dash with Google separately from fans. It provides basic identity information, including name, email address, email verification status, and profile image when available. We store administrator identity, Google account identifiers and authentication tokens, and session information to authenticate approved administrators and manage access. Session information may include IP address and browser information. The app requests only basic identity scopes: email, profile, and OpenID. It does not request access to Gmail messages, Drive files, or Calendar data.</p>
    <p>Only emails approved in Diggy Dash can access the dashboard. Removing approval revokes dashboard access and existing sessions.</p>
    <h2>Cookies and operational information</h2>
    <p>Essential cookies maintain administrator sessions, which last up to eight hours, and the short-lived fan Google sign-up cookie described above. Fan song access does not require a browser cookie: once a tag has a completed signup, anyone with its link can play or download the shared song on any browser or device. The link does not reveal saved fan contact details. Deleting the signup removes download access until that tag receives a new signup; deleting the tag invalidates its link. Signup does not verify ownership of a tag; a Google signup verifies only that the email belongs to the Google account used.</p>
    <p>The website uses short-lived hashed request counters to limit repeated submissions. Hosting and authentication services may process request and security logs, including IP addresses and browser information. We have not added advertising trackers to this signup or download flow.</p>
    <h2>Storage and access</h2>
    <p>Vercel hosts the website and stores the shared song in private Vercel Blob storage. Neon stores fan records and administrator authentication data. Google processes fan Google sign-up and administrator sign-in. These services process information to operate the website. Approved administrators can view, edit, delete, and export fan contact records; contact details are not shown to other fans or stored on the physical NFC tag.</p>
    <h2>Keeping and removing information</h2>
    <p>Fan records remain until removed by an administrator or in response to a request handled by the team. Administrator session access expires as described above. Service logs, backups, and older private song uploads may remain separately under the services’ or team’s storage practices; deleting a dashboard record does not promise immediate removal from every backup or log.</p>
    <p>To request access to, correction of, or deletion of your information, or ask a privacy question, email <a href="mailto:silvir@2birds.studio">silvir@2birds.studio</a>, the contact listed on Diggy’s website. Include enough information to identify the relevant record; the team may need to confirm your request.</p>
    <h2>Other websites</h2>
    <p>Links to music, video, and social services lead to other websites with their own privacy practices.</p>
    <p><Link href="/">Visit Diggy’s website</Link></p>
  </main>;
}
