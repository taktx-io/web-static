// A small, fixed catalogue for engine tests (independent of the real content).
import { Vfs } from '../../../site/lib/vfs.mjs';

const doc = (path, order, title, text, extra = {}) => ({ path, order, title, description: title, updated: '2026-01-01', size: text.length, ...extra, text });
const DOCS = [
  doc('README.md', 0, 'Home', '# Home\nAI-native engineering.\nArchitecture first.'),
  doc('about.md', 50, 'About', '# About\nTaktX is an engineering studio.\nFounder: Eric.'),
  doc('contact.md', 70, 'Contact', '# Contact\nEmail: hello@example.org'),
  doc('help.md', 90, 'Help', '# Help\nType help.'),
  doc('expertise/README.md', 10, 'Expertise', '# Expertise\nFive areas.'),
  doc('expertise/software-architecture.md', 30, 'Software Architecture', '# Software Architecture\nEvent-driven systems with Kafka.\nBPMN and Camunda.\nkafka in lower case.'),
  doc('expertise/agentic-ai.md', 10, 'Agentic AI', '# Agentic AI\nAgents with evaluations.'),
  doc('products/README.md', 30, 'Products', '# Products\nOur products.'),
  doc('products/flow/README.md', 10, 'TaktX Flow', '# TaktX Flow\nBPMN engine on Kafka.'),
  doc('products/babbl/README.md', 20, 'Babbl', '# Babbl\nVoice companion.'),
];

const IMAGES = [
  { path: 'products/babbl/photo.jpg', doc: 'products/babbl/README.md', src: '/assets/images/photo.jpg', mono: '/assets/phosphor/photo-1.png', alt: 'A photo', width: 1200, height: 600, monoWidth: 360, monoHeight: 180, size: 12345 },
];
export const vfs = new Vfs({ lang: 'en', docs: DOCS, images: IMAGES });
const texts = new Map(DOCS.map((d) => [d.path, d.text]));
export const env = { vfs, text: (p) => texts.get(p), lang: 'en' };
export const envNl = { ...env, lang: 'nl' };
export const session = (cwd = '', history = []) => ({ cwd, history });
