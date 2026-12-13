// Client-side static ES imports for all local KaamSaathi image assets.
// IMPORTANT: Never import this module from server.ts or src/server/** (tsx crashes on .jpg imports).

import heroWorksiteTeam from '../assets/images/hero_worksite_team_1794732188432.jpg';
import heroWorkersLegacy from '../assets/images/kaamsaathi_hero_workers_1794203446842.jpg';
import skillTrainingWorkshop from '../assets/images/skill_training_workshop_1794203448943.jpg';
import welfareSchemesDesk from '../assets/images/welfare_schemes_desk_1794203449214.jpg';
import workerIdentityVerification from '../assets/images/worker_identity_verification_1794203447947.jpg';
import tradeElectricianPlumbing from '../assets/images/trade_electrician_plumbing_1794732189512.jpg';
import tradeCarpentryPainting from '../assets/images/trade_carpentry_painting_1794732189499.jpg';
import learningSafetyIllustration from '../assets/images/learning_safety_illustration_1794732189228.jpg';
import aiGuideMentorPortrait from '../assets/images/ai_guide_mentor_portrait_1794732190654.jpg';
import sceneDiverseIndiaMorning from '../assets/images/scene_diverse_india_morning_1794734374348.jpg';
import professionHealthcareOffice from '../assets/images/profession_healthcare_office_1794734374642.jpg';
import entrepreneurSmallBusiness from '../assets/images/entrepreneur_small_business_1794734375622.jpg';

export const MEDIA_ASSETS = {
  heroWorksiteTeam,
  heroWorkersLegacy,
  skillTrainingWorkshop,
  welfareSchemesDesk,
  workerIdentityVerification,
  tradeElectricianPlumbing,
  tradeCarpentryPainting,
  learningSafetyIllustration,
  aiGuideMentorPortrait,
  sceneDiverseIndiaMorning,
  professionHealthcareOffice,
  entrepreneurSmallBusiness,
} as const;

const LEGACY_PATH_MAP: Record<string, string> = {
  '/src/assets/images/kaamsaathi_hero_workers_1794203446842.jpg': heroWorkersLegacy,
  '/src/assets/images/skill_training_workshop_1794203448943.jpg': skillTrainingWorkshop,
  '/src/assets/images/welfare_schemes_desk_1794203449214.jpg': welfareSchemesDesk,
  '/src/assets/images/worker_identity_verification_1794203447947.jpg': workerIdentityVerification,
  '/src/assets/images/hero_worksite_team_1794732188432.jpg': heroWorksiteTeam,
  '/src/assets/images/trade_electrician_plumbing_1794732189512.jpg': tradeElectricianPlumbing,
  '/src/assets/images/trade_carpentry_painting_1794732189499.jpg': tradeCarpentryPainting,
  '/src/assets/images/learning_safety_illustration_1794732189228.jpg': learningSafetyIllustration,
  '/src/assets/images/ai_guide_mentor_portrait_1794732190654.jpg': aiGuideMentorPortrait,
  '/src/assets/images/scene_diverse_india_morning_1794734374348.jpg': sceneDiverseIndiaMorning,
  '/src/assets/images/profession_healthcare_office_1794734374642.jpg': professionHealthcareOffice,
  '/src/assets/images/entrepreneur_small_business_1794734375622.jpg': entrepreneurSmallBusiness,
};

export function resolveMediaSrc(rawSrc?: string | null, fallbackKey: keyof typeof MEDIA_ASSETS = 'skillTrainingWorkshop'): string {
  if (!rawSrc) return MEDIA_ASSETS[fallbackKey];
  if (LEGACY_PATH_MAP[rawSrc]) return LEGACY_PATH_MAP[rawSrc];
  return rawSrc;
}
