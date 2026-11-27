// Fills the LOCAL dev database with clearly-marked demo data for previewing the dashboard.
// Wipes every table first. Never run against production.
import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5433/postgres";
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error("seed-demo only runs against a local database");
const db = postgres(url, { max: 1 });

await db`truncate table two_factor, session, account, verification, "user", approvals, messages, tasks, invoices,
  deliverables, projects, clients, audit_log, settings, chat_messages, accounts_state, agent_runs, job_keys cascade`;

const [ali] = await db`insert into clients (name, whatsapp_jid, notes) values ('Demo · Ali Khan', 'demo-ali@s.whatsapp.net', 'Restaurant website + logo') returning id`;
const [sara] = await db`insert into clients (name, whatsapp_jid, notes) values ('Demo · Sara Studio', 'demo-sara@s.whatsapp.net', 'YouTube intro videos') returning id`;
const [web] = await db`insert into projects (client_id, title) values (${ali.id}, 'Restaurant website') returning id`;
const [vid] = await db`insert into projects (client_id, title) values (${sara.id}, 'Channel intro video') returning id`;
const inDays = (n) => new Date(Date.now() + n * 86400000);
await db`insert into tasks (project_id, title, status, due_at) values
  (${web.id}, 'Homepage design', 'done', ${inDays(-2)}),
  (${web.id}, 'Menu page', 'doing', ${inDays(3)}),
  (${web.id}, 'New logo (requested on WhatsApp)', 'todo', ${inDays(8)}),
  (${vid.id}, 'Intro video v2', 'doing', ${inDays(2)})`;
await db`insert into invoices (client_id, amount, currency, status, due_at) values
  (${ali.id}, 350, 'USD', 'sent', ${inDays(5)}),
  (${sara.id}, 120, 'USD', 'draft', ${inDays(10)})`;
await db`insert into deliverables (project_id, title, url) values (${web.id}, 'Homepage mockup v1', 'https://example.com/demo-homepage.png')`;
const ago = (m) => new Date(Date.now() - m * 60000);
await db`insert into messages (client_id, wa_message_id, direction, body, received_at, handled_at) values
  (${ali.id}, 'demo-1', 'in', 'Salam! Menu page kab tak ready hoga?', ${ago(300)}, ${ago(299)}),
  (${ali.id}, 'out:demo-1', 'out', 'Wa alaikum salam! Menu page 3 din mein ready ho jayega.', ${ago(299)}, ${ago(299)}),
  (${ali.id}, 'demo-2', 'in', 'Ek naya logo bhi chahiye, kitna lagega?', ${ago(120)}, ${ago(119)}),
  (${sara.id}, 'demo-3', 'in', 'Intro video ka v2 kab milega?', ${ago(45)}, ${ago(44)})`;
await db`insert into approvals (kind, payload, preview, reason) values
  ('client_reply', ${db.json({ clientId: ali.id, chatId: "demo-ali@s.whatsapp.net", text: "Ji zaroor! Logo ka price main confirm kar ke aaj shaam tak batata hoon." })},
   'Ji zaroor! Logo ka price main confirm kar ke aaj shaam tak batata hoon.', 'Asks for the price of a new logo'),
  ('client_reply', ${db.json({ clientId: sara.id, chatId: "demo-sara@s.whatsapp.net", text: "Intro video v2 kal tak aap ko bhej doon ga." })},
   'Intro video v2 kal tak aap ko bhej doon ga.', 'Asks for a delivery date')`;
await db`insert into settings (key, value) values ('latestBrief', ${db.json({
  text: "DEMO BRIEF\n\n2 cheezein aap ke approval ka intezar kar rahi hain:\n• Ali Khan ne naye logo ka price poocha hai, draft jawab tayyar hai.\n• Sara Studio intro video v2 ki date poochh rahi hain.\n\nKya hua:\n• Ali Khan ko menu page ka status khud bata diya gaya (simple reply).\n• Naya task bana: \"New logo (requested on WhatsApp)\".\n\nAage: Menu page 3 din mein due hai, Ali ka invoice (USD 350) 5 din mein due hai.",
  createdAt: new Date().toISOString(), since: ago(24 * 60).toISOString(), pending: 2,
})})`;
await db`insert into settings (key, value) values ('latestMeeting', ${db.json({
  createdAt: new Date().toISOString(),
  segments: [
    { agent: "manager", text: "Good morning boss! Aaj ki meeting shuru karti hoon, zyada time nahi loongi... promise.", speech: "گڈ مارننگ باس! آج کی میٹنگ شروع کرتی ہوں، زیادہ ٹائم نہیں لوں گی... پرامس۔" },
    { agent: "whatsapp-client", text: "Ali Khan ne naye logo ka price poocha hai, aur Sara Studio intro video v2 ki date poochh rahi hain.", speech: "علی خان نے نئے لوگو کی قیمت پوچھی ہے، اور سارہ اسٹوڈیو انٹرو ویڈیو وی ٹو کی تاریخ پوچھ رہی ہیں۔" },
    { agent: "reply-writer", text: "Dono ke jawab maine draft kar diye hain, bas aap ki approval chahiye.", speech: "دونوں کے جواب میں نے ڈرافٹ کر دیے ہیں، بس آپ کی اپروول چاہیے۔" },
    { agent: "manager", text: "Bas itna hi. Do approvals aap ka intezar kar rahi hain... aur main bhi.", speech: "بس اتنا ہی۔ دو اپروولز آپ کا انتظار کر رہی ہیں... اور میں بھی۔" },
  ],
})})`;
await db.end();
console.log("Demo data loaded. Open http://localhost:3000/setup to create your owner account.");
