'use strict';

const express = require('express');
const config = require('../config');
const { ah, requireAdmin } = require('../auth');
const challenge = require('../challenge');
const { storage, ALLOWED, MAX_BYTES, extOf, isValidObjectPath, newObjectPath } = require('../storage');

/** Público: a tela inicial pergunta se a tela dividida do desafio deve aparecer. */
const publicRouter = express.Router();
publicRouter.get('/challenge', ah(async (req, res) => {
  res.json(challenge.publicView(await challenge.load()));
}));

// Vídeo do 1º dia do calendário: só enquanto o desafio está aparecendo.
publicRouter.get('/challenge/video', ah(async (req, res) => {
  const cfg = await challenge.load();
  if (!challenge.isActive(cfg) || !cfg.introVideo) return res.status(404).json({ error: 'Vídeo indisponível.' });
  const { path, name, mime } = cfg.introVideo;
  await storage.send(res, { stored_name: path, original_name: name, mime_type: mime }, { inline: true });
}));

/** Painel Admin: ver e alterar o Desafio dos 21 dias (só administrador). */
const adminRouter = express.Router();
adminRouter.use(requireAdmin);

const adminView = (cfg) => ({ ...cfg, status: challenge.statusOf(cfg), today: challenge.todayBR() });

adminRouter.get('/', ah(async (req, res) => {
  res.json(adminView(await challenge.load()));
}));

// PUT salva período e regras (e o liga/desliga, se vier); PATCH serve para só ligar/desligar.
// Nos dois, campo que não vier mantém o valor guardado.
const update = ah(async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if ('enabled' in body && typeof body.enabled !== 'boolean') return res.status(400).json({ error: 'Valor de "ligado" inválido.' });
  const { value, error } = challenge.merge(await challenge.load(), body);
  if (error) return res.status(400).json({ error });
  res.json(adminView(await challenge.save(value, req.user.id)));
});
adminRouter.put('/', update);
adminRouter.patch('/', update);

// Vídeo do 1º dia: o navegador pede um endereço de envio, manda o arquivo (direto ao Supabase em
// produção; no modo local, para /api/admin/uploads/local) e depois confirma aqui.
adminRouter.post('/video/upload', ah(async (req, res) => {
  const fileName = String(req.body?.fileName || '').slice(0, 200);
  const size = Number(req.body?.size);
  if (!challenge.isVideoFile(fileName)) return res.status(400).json({ error: 'Envie um vídeo .mp4, .webm ou .mov.' });
  if (!Number.isFinite(size) || size <= 0) return res.status(400).json({ error: 'Arquivo vazio.' });
  if (size > MAX_BYTES) return res.status(400).json({ error: `Vídeo maior que o limite de ${config.MAX_UPLOAD_MB} MB.` });
  const objectPath = newObjectPath(extOf(fileName));
  res.status(201).json({ objectPath, upload: await storage.createUpload(objectPath, ALLOWED[extOf(fileName)].mime) });
}));

adminRouter.post('/video', ah(async (req, res) => {
  const objectPath = req.body?.objectPath;
  const name = String(req.body?.originalName || '').slice(0, 200);
  if (!isValidObjectPath(objectPath) || !challenge.isVideoFile(objectPath)) return res.status(400).json({ error: 'Envio inválido.' });
  if (extOf(name) !== extOf(objectPath)) return res.status(400).json({ error: 'Nome de arquivo inconsistente.' });
  const stat = await storage.stat(objectPath);
  if (!stat) return res.status(400).json({ error: 'O vídeo não chegou ao armazenamento. Tente enviar novamente.' });
  if (stat.size > MAX_BYTES) {
    await storage.remove(objectPath);
    return res.status(400).json({ error: `Vídeo maior que o limite de ${config.MAX_UPLOAD_MB} MB.` });
  }
  const cfg = await challenge.load();
  const old = cfg.introVideo;
  const saved = await challenge.save({ ...cfg, introVideo: { path: objectPath, name } }, req.user.id);
  if (old && old.path !== objectPath) await storage.remove(old.path);
  res.json(adminView(saved));
}));

adminRouter.delete('/video', ah(async (req, res) => {
  const cfg = await challenge.load();
  const old = cfg.introVideo;
  const saved = await challenge.save({ ...cfg, introVideo: null }, req.user.id);
  if (old) await storage.remove(old.path);
  res.json(adminView(saved));
}));

module.exports = { publicRouter, adminRouter };
