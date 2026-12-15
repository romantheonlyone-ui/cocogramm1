#!/usr/bin/env node
'use strict';

// Создание/обновление web-сервиса Cocogramm на Render через API.
// Запуск: node --env-file=.env tools/render-deploy.js
//
// Требует RENDER_API_KEY, DATABASE_URL, BREVO_API_KEY, MAIL_FROM.

const API = 'https://api.render.com/v1';
const SERVICE_NAME = 'cocogramm-pink-2026';
const PUBLIC_URL = `https://${SERVICE_NAME}.onrender.com`;
const REPO = 'https://github.com/romantheonlyone-ui/cocogramm1';

function requireEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) throw new Error(`Не задан ${name}`);
  return value;
}

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${requireEnv('RENDER_API_KEY')}`,
      accept: 'application/json',
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    const detail = typeof data === 'string' ? data : JSON.stringify(data);
    throw new Error(`Render API ${options.method || 'GET'} ${path}: ${response.status} ${detail.slice(0, 600)}`);
  }
  return data;
}

function envVars() {
  return [
    { key: 'NODE_ENV', value: 'production' },
    { key: 'COCOGRAMM_DOWNLOADS', value: 'downloads' },
    { key: 'DATABASE_URL', value: requireEnv('DATABASE_URL') },
    { key: 'BREVO_API_KEY', value: requireEnv('BREVO_API_KEY') },
    { key: 'MAIL_FROM', value: requireEnv('MAIL_FROM') },
    { key: 'MAIL_FROM_NAME', value: String(process.env.MAIL_FROM_NAME || 'Cocogramm').trim() },
    { key: 'PUBLIC_URL', value: PUBLIC_URL },
  ];
}

async function main() {
  const owners = await api('/owners?limit=20');
  const owner = Array.isArray(owners) ? owners[0]?.owner : owners?.owner;
  if (!owner?.id) throw new Error('Не удалось получить ownerId Render');
  console.log(`Workspace: ${owner.name || owner.id} (${owner.id})`);

  const list = await api('/services?limit=100');
  const services = Array.isArray(list) ? list.map((item) => item.service || item) : [];
  let service = services.find((item) => item.name === SERVICE_NAME);

  if (!service) {
    console.log(`Создаю сервис ${SERVICE_NAME}...`);
    const created = await api('/services', {
      method: 'POST',
      body: JSON.stringify({
        type: 'web_service',
        name: SERVICE_NAME,
        ownerId: owner.id,
        repo: REPO,
        branch: 'main',
        autoDeployTrigger: 'commit',
        envVars: envVars(),
        serviceDetails: {
          runtime: 'node',
          plan: 'free',
          region: 'frankfurt',
          healthCheckPath: '/api/health',
          envSpecificDetails: {
            buildCommand: 'npm ci --omit=dev',
            startCommand: 'node server/index.js',
          },
        },
      }),
    });
    service = created.service || created;
    console.log(`Сервис создан: ${service.id}`);
    console.log(`URL: ${service.serviceDetails?.url || PUBLIC_URL}`);
    console.log(`Deploy: ${created.deployId || '(запущен)'}`);
    return;
  }

  console.log(`Сервис уже существует: ${service.id}`);
  console.log(`URL: ${service.serviceDetails?.url || '(нет)'}`);
  await api(`/services/${service.id}/env-vars`, {
    method: 'PUT',
    body: JSON.stringify(envVars()),
  });
  console.log('Переменные окружения обновлены.');
  const deploy = await api(`/services/${service.id}/deploys`, {
    method: 'POST',
    body: JSON.stringify({ clearCache: 'do_not_clear' }),
  });
  console.log(`Deploy: ${deploy.id || deploy.deployId || '(запущен)'}`);
}

main().catch((error) => {
  console.error(`Ошибка: ${error.message}`);
  process.exit(1);
});
