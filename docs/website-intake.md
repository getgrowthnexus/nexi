# Website orders into Nexi

New contact and order forms on getgrowthnexus.com become cards on Nexi's **Orders** page (stage "Inquiry").

## 1. Turn it on (VPS, once)

```bash
cd /opt/nexi
git pull
echo "NEXI_INTAKE_SECRET=$(openssl rand -hex 32)" >> .env.production
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
# apply migration 0011_orders as for earlier migrations (see docs/runbook.md)
```

Keep the secret; the website needs the same value.

## 2. Send forms from the website's server

The secret must never reach the browser. Call Nexi from the website's server code (a Next.js route
handler or server action), after the form's own validation:

```ts
await fetch("https://nexi.getgrowthnexus.com/api/intake/order", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    authorization: `Bearer ${process.env.NEXI_INTAKE_SECRET}`,
  },
  body: JSON.stringify({
    name: form.name,            // required
    email: form.email,          // email or phone required
    phone: form.phone,          // e.g. +92 300 1234567
    message: form.message,
    service: form.package,      // e.g. "Business website"
    budget: form.budget,        // number, optional
    currency: "USD",            // 3 letters, optional
    kind: "order",              // "lead" (contact form) or "order" (order form)
    ref: form.id,               // the website's own id; a resend with the same ref is ignored
  }),
});
```

Answers: `201 {orderId, created: true}`, `200 {orderId, created: false}` for a repeat `ref`,
`400` for bad fields, `401` for a wrong or missing secret.

## 3. Test it

```bash
curl -i https://nexi.getgrowthnexus.com/api/intake/order \
  -H "authorization: Bearer $NEXI_INTAKE_SECRET" -H "content-type: application/json" \
  -d '{"name":"Test lead","email":"test@example.com","service":"Landing page","ref":"test-1"}'
```

Then open Nexi > Orders: the card is under Inquiry. Move it with its stage menu.
