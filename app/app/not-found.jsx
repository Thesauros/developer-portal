import s from "./not-found.module.css";

export const metadata = {
  title: "Thesauros · Page not found",
  robots: { index: false, follow: false },
};

// An address the app does not have. It says so and offers the way back,
// instead of opening a page the address never named.
export default function NotFound() {
  return (
    <main className={s.page}>
      <a className={s.brand} href="/">
        <img src="/brand/mark.svg" width="26" height="26" alt="" />
        Thesauros
      </a>
      <div className={s.body}>
        <p className={s.code}>404</p>
        <h1>This page does not exist</h1>
        <p>The address may be mistyped, or the page has moved.</p>
        <a className={s.action} href="/app/individual">
          Open the app
        </a>
      </div>
    </main>
  );
}
