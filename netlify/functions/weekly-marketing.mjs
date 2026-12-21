// Les campagnes promotionnelles automatiques sont désactivées.
// Les messages indispensables (sécurité, connexion, facturation, récupération de compte)
// restent gérés par leurs fonctions transactionnelles dédiées.
export default async () => new Response(JSON.stringify({
  ok: true,
  disabled: true,
  reason: 'Promotional email campaigns require an explicit, separately recorded opt-in.'
}), {
  status: 200,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});
