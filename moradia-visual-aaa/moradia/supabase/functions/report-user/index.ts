import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPPORT_EMAIL = 'satorogojohyomensukuna@gmail.com';
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char] || char);
}
function readDefaultKey(jsonEnvName: string, legacyEnvName: string) {
  const raw = Deno.env.get(jsonEnvName);
  if (raw) {
    try {
      const keys = JSON.parse(raw);
      if (keys.default) return String(keys.default);
      const first = Object.values(keys)[0];
      if (first) return String(first);
    } catch { /* use legacy variable below */ }
  }
  return Deno.env.get(legacyEnvName) || '';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const publishableKey = readDefaultKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
    const serviceKey = readDefaultKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
    const resendKey = Deno.env.get('RESEND_API_KEY') || '';
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') || '';
    if (!supabaseUrl || !publishableKey || !serviceKey) {
      return json({ error: 'Configuração segura do Supabase ausente na Edge Function.' }, 500);
    }

    const authorization = req.headers.get('Authorization') || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) return json({ error: 'Entre na sua conta para enviar uma denúncia.' }, 401);

    const authClient = createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: 'Sessão inválida. Entre novamente.' }, 401);
    const reporter = authData.user;

    const payload = await req.json().catch(() => ({}));
    const reportedUserId = String(payload.reportedUserId || '').trim();
    const propertyId = payload.propertyId ? String(payload.propertyId).trim() : null;
    const reason = String(payload.reason || '').trim();
    const details = String(payload.details || '').trim();
    const allowedReasons = [
      'Suspeita de golpe ou fraude',
      'Anúncio falso ou informações enganosas',
      'Ofensas, assédio ou ameaças',
      'Spam ou comportamento abusivo',
      'Outro motivo',
    ];
    if (!reportedUserId || reportedUserId === reporter.id) return json({ error: 'Não é possível denunciar sua própria conta.' }, 400);
    if (!allowedReasons.includes(reason)) return json({ error: 'Selecione um motivo válido para a denúncia.' }, 400);
    if (details.length < 10 || details.length > 2000) return json({ error: 'Descreva o ocorrido com 10 a 2000 caracteres.' }, 400);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { count, error: rateError } = await admin.from('reports')
      .select('id', { count: 'exact', head: true })
      .eq('reporter_id', reporter.id)
      .gte('created_at', new Date(Date.now() - 60 * 60 * 1000).toISOString());
    if (rateError) throw rateError;
    if ((count || 0) >= 3) return json({ error: 'Limite de denúncias atingido. Tente novamente mais tarde.' }, 429);

    const { data: target, error: targetError } = await admin.from('profiles')
      .select('id,full_name,city,state')
      .eq('id', reportedUserId)
      .maybeSingle();
    if (targetError) throw targetError;
    if (!target) return json({ error: 'O perfil denunciado não foi encontrado.' }, 404);

    let property: Record<string, unknown> | null = null;
    if (propertyId) {
      const { data, error } = await admin.from('properties')
        .select('id,title,city,state,status,owner_id')
        .eq('id', propertyId)
        .maybeSingle();
      if (error) throw error;
      if (!data || data.owner_id !== reportedUserId) return json({ error: 'O imóvel informado não pertence ao perfil denunciado.' }, 400);
      property = data;
    }

    const { data: inserted, error: insertError } = await admin.from('reports').insert({
      reporter_id: reporter.id,
      reported_user_id: reportedUserId,
      property_id: propertyId,
      reason,
      details,
      email_status: 'pending',
    }).select('id,created_at').single();
    if (insertError) throw insertError;

    if (!resendKey || !fromEmail) {
      await admin.from('reports').update({ email_status: 'failed' }).eq('id', inserted.id);
      return json({ error: 'Denúncia registrada, mas o envio de e-mail ainda não foi configurado. Configure RESEND_API_KEY e RESEND_FROM_EMAIL na Supabase Edge Function.' }, 503);
    }

    const reporterName = String(reporter.user_metadata?.full_name || reporter.email || reporter.id);
    const propertyLine = property
      ? `${String(property.title)} — ${String(property.city)}, ${String(property.state)} (status: ${String(property.status)})`
      : 'Denúncia de perfil, sem imóvel vinculado.';
    const subject = `[Moradia] Nova denúncia — ${reason}`;
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:680px;margin:auto;color:#192820">
        <h2>Nova denúncia recebida — Moradia</h2>
        <p><b>Protocolo:</b> ${escapeHtml(inserted.id)}</p>
        <p><b>Data:</b> ${escapeHtml(new Date(inserted.created_at).toLocaleString('pt-BR', { timeZone: 'America/Bahia' }))}</p>
        <hr><h3>Quem denunciou</h3>
        <p>${escapeHtml(reporterName)}<br>${escapeHtml(reporter.email || 'E-mail não disponível')}<br>ID: ${escapeHtml(reporter.id)}</p>
        <h3>Perfil denunciado</h3><p>${escapeHtml(target.full_name)}<br>ID: ${escapeHtml(target.id)}</p>
        <h3>Imóvel relacionado</h3><p>${escapeHtml(propertyLine)}</p>
        <h3>Motivo</h3><p>${escapeHtml(reason)}</p>
        <h3>Relato</h3><p style="white-space:pre-wrap">${escapeHtml(details)}</p>
      </div>`;
    const text = [
      'Nova denúncia recebida — Moradia',
      `Protocolo: ${inserted.id}`,
      `Data: ${new Date(inserted.created_at).toISOString()}`,
      `Denunciante: ${reporterName} (${reporter.email || 'sem e-mail'}) — ${reporter.id}`,
      `Perfil denunciado: ${target.full_name} — ${target.id}`,
      `Imóvel: ${propertyLine}`,
      `Motivo: ${reason}`,
      `Relato: ${details}`,
    ].join('\n\n');

    const mailResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: fromEmail, to: [SUPPORT_EMAIL], subject, html, text }),
    });
    if (!mailResponse.ok) {
      const errorText = await mailResponse.text();
      await admin.from('reports').update({ email_status: 'failed' }).eq('id', inserted.id);
      console.error('[report-user] Resend error:', errorText);
      return json({ error: 'A denúncia foi registrada, mas não foi possível entregar o e-mail ao suporte. Verifique o remetente do Resend.' }, 502);
    }

    await admin.from('reports').update({ email_status: 'sent' }).eq('id', inserted.id);
    return json({ ok: true, reportId: inserted.id, message: 'Denúncia enviada ao suporte.' });
  } catch (error) {
    console.error('[report-user]', error);
    return json({ error: 'Não foi possível processar a denúncia. Tente novamente mais tarde.' }, 500);
  }
});
