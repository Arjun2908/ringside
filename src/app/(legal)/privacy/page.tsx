export const metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <>
      <h1>Privacy</h1>
      <p className="lede">Ringside is a private, non-commercial app run by one person for their own household. It is not a public service. This page says what it stores and what it does with it.</p>

      <h2>What it collects</h2>
      <p>When you sign in with Oura, Ringside receives the data you approve on Oura&rsquo;s consent screen: your email address, basic profile details, and your ring&rsquo;s sleep, readiness, activity, heart rate, stress, workout, session, tag, blood oxygen and ring information. It also stores the access tokens Oura issues so it can keep that data up to date.</p>
      <p>Ringside never sees your Oura password. It sets one cookie to keep you signed in, one to remember your theme, and a short-lived one while you sign in. It has no advertising, analytics or tracking scripts.</p>

      <h2>What it does with it</h2>
      <p>Your data is used only to show you your own charts and statistics. It is not sold, shared with third parties, used for advertising, or given to any AI model. All analysis is ordinary statistics run on the server.</p>
      <p>If you join a household with one other person, that person sees only the categories you switch on under Together. Nothing is shared until you turn it on, and you can turn it off or leave at any time.</p>

      <h2>Where it is kept</h2>
      <p>Data is stored in a Postgres database hosted by Neon, and the app runs on Vercel. Oura tokens are encrypted before they are stored.</p>

      <h2>Deleting your data</h2>
      <p>Settings has a &ldquo;Delete everything&rdquo; control that removes your account, every stored record and your Oura tokens from Ringside straight away. You can also remove Ringside&rsquo;s access from your Oura account at any time; data in Oura itself is never changed by this app. Settings also lets you download your daily metrics.</p>

      <h2>Contact</h2>
      <p>Questions go to the person who gave you the link to this app.</p>
    </>
  );
}
