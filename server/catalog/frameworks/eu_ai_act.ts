import type { Framework } from '../types'
import { reqBuilder } from './helpers'

const r = reqBuilder('eu_ai_act')
const HIGH_RISK = '2027-12-02' // Annex III high-risk duties, as delayed by Regulation (EU) 2026/1744

export const euAiAct: Framework = {
  id: 'eu_ai_act',
  name: 'EU Artificial Intelligence Act (Regulation (EU) 2024/1689)',
  shortName: 'EU AI Act',
  jurisdiction: 'EU',
  kind: 'law',
  description:
    'Risk-based rules for AI systems placed on the EU market or used in the EU. Prohibited practices and AI literacy have applied since 2 Feb 2025 and general-purpose AI rules since 2 Aug 2025. Regulation (EU) 2026/1744 moved the Annex III high-risk duties to 2 Dec 2027 and AI in regulated products (Annex I) to 2 Aug 2028.',
  requirements: [
    r('art4', 'Art. 4', 'AI literacy', 'training',
      'Make sure staff who build or use AI systems have enough understanding of how they work and their risks.', '2025-02-02'),
    r('art5', 'Art. 5', 'Prohibited AI practices', 'ai',
      'Do not use banned practices: social scoring, manipulative techniques, emotion recognition at work or school, untargeted face scraping, and similar.', '2025-02-02'),
    r('art6', 'Art. 6, Annex III', 'Classify high-risk AI systems', 'ai',
      'Check whether each AI system is high-risk — e.g. credit scoring, recruitment, education, essential services, biometrics — and record the classification.', HIGH_RISK),
    r('art9', 'Art. 9', 'Risk management system', 'ai',
      'Providers of high-risk AI run a risk management process across the whole life cycle of the system.', HIGH_RISK),
    r('art10', 'Art. 10', 'Data and data governance', 'ai',
      'Training, validation and test data for high-risk AI must be relevant, representative, checked for bias and well governed. Special category data may be used for bias detection with safeguards.', HIGH_RISK),
    r('art13', 'Art. 13', 'Transparency and instructions for deployers', 'ai',
      'High-risk AI comes with clear instructions for use: purpose, accuracy, limitations and the human oversight needed.', HIGH_RISK),
    r('art14', 'Art. 14', 'Human oversight', 'ai',
      'High-risk AI must be designed so that people can understand, monitor, override and stop it.', HIGH_RISK),
    r('art26', 'Art. 26', 'Duties of deployers', 'ai',
      'Organisations using high-risk AI follow the instructions, assign trained human oversight, monitor operation, keep logs for at least 6 months and inform affected workers.', HIGH_RISK),
    r('art27', 'Art. 27', 'Fundamental rights impact assessment', 'ai',
      'Public bodies and deployers using AI for credit scoring or life and health insurance pricing assess the impact on fundamental rights before first use.', HIGH_RISK),
    r('art50', 'Art. 50', 'Transparency for chatbots and generated content', 'transparency',
      'Tell people when they are talking to an AI system, and mark AI-generated or manipulated content (deepfakes) as such.', '2026-08-02'),
    r('art53', 'Art. 53', 'General-purpose AI model providers', 'ai',
      'Providers of general-purpose AI models keep technical documentation, give information to downstream providers, respect copyright and publish a training-data summary.', '2025-08-02'),
  ],
}
