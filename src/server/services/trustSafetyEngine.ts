import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db } from '../database/db.ts';
import { DbOperations } from '../database/operations.ts';
import { config } from '../config/env.ts';
import { logger } from './logger.ts';
import {
  User,
  JobPosting,
  RiskAssessment,
  RiskFactor,
  RiskTier,
} from '../../types/index.ts';

const ai = config.geminiApiKey
  ? new GoogleGenAI({
      apiKey: config.geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

export class TrustSafetyEngine {
  // 1. Privacy-preserving salted HMAC hash with Indian phone normalization
  public static hashIdentifier(raw: string): string {
    if (!config.piiHashSalt) {
      throw new Error('PII_HASH_SALT is not configured.');
    }
    let digits = raw.replace(/\D/g, '').trim();
    if (digits.length === 12 && digits.startsWith('91')) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    return crypto.createHmac('sha256', config.piiHashSalt).update(digits).digest('hex');
  }

  // 2. Duplicate Account Detection via persistent user directory
  public static async detectDuplicateAccounts(
    phone: string,
    excludeUserId?: string
  ): Promise<{
    isDuplicate: boolean;
    duplicateCount: number;
    matchedUserIds: string[];
  }> {
    const phoneHash = this.hashIdentifier(phone);
    const users = await DbOperations.listUsers();
    const matched = users.filter((u) => {
      if (excludeUserId && u.id === excludeUserId) return false;
      const userHash = u.phoneHash || this.hashIdentifier(u.phone);
      return userHash === phoneHash;
    });

    return {
      isDuplicate: matched.length > 0,
      duplicateCount: matched.length,
      matchedUserIds: matched.map((u) => u.id),
    };
  }

  // 3. Suspicious Mobile Number Pattern Detection
  public static analyzePhonePattern(rawPhone: string): {
    isSuspicious: boolean;
    reasons: string[];
  } {
    const reasons: string[] = [];
    const digitsOnly = rawPhone.replace(/\D/g, '');
    const last10 = digitsOnly.slice(-10);

    if (last10.length !== 10) {
      reasons.push('Invalid phone length (Must be exactly 10 digits for Indian telecom network)');
      return { isSuspicious: true, reasons };
    }

    const firstDigit = last10[0];
    if (!['6', '7', '8', '9'].includes(firstDigit)) {
      reasons.push(`Suspicious telecom series: Indian mobile numbers must start with 6, 7, 8, or 9 (starts with ${firstDigit})`);
    }

    const isRepeated = /^(\d)\1{7,}$/.test(last10);
    if (isRepeated) {
      reasons.push('Synthetic pattern: 8 or more repeated identical digits');
    }

    const sequentialAsc = '0123456789';
    const sequentialDesc = '9876543210';
    if (sequentialAsc.includes(last10.slice(0, 7)) || sequentialDesc.includes(last10.slice(0, 7))) {
      reasons.push('Sequential number sequence detected (likely synthetic/test account)');
    }

    if (['1234567890', '9876543210', '9999999999', '0000000000'].includes(last10)) {
      reasons.push('Known dummy/placeholder telephone number');
    }

    return {
      isSuspicious: reasons.length > 0,
      reasons,
    };
  }

  // 4. Fake Job Description & Advance Fee Scam Pattern Detection
  public static analyzeJobContent(job: Partial<JobPosting>): {
    flagged: boolean;
    score: number;
    patterns: string[];
  } {
    const patterns: string[] = [];
    let score = 0;

    const fullText = `${job.title || ''} ${job.description || ''}`.toLowerCase();

    const advanceFeeTriggers = [
      'security deposit',
      'registration fee',
      'advance payment required',
      'pay before joining',
      'processing fee',
      'uniform charge',
      'tool deposit',
      'bribe',
      'activation fee',
    ];

    for (const trigger of advanceFeeTriggers) {
      if (fullText.includes(trigger)) {
        score += 45;
        patterns.push(`Advance Fee Scam Pattern: Mentions "${trigger}"`);
      }
    }

    const dailyWage = Number(job.wageAmount);
    if (job.wageType === 'daily' || !job.wageType) {
      if (dailyWage > 4000) {
        score += 35;
        patterns.push(`Unrealistically Inflated Wage: ₹${dailyWage}/day exceeds benchmarks for ${job.occupation || 'trade'}`);
      } else if (dailyWage < 300 && dailyWage > 0) {
        score += 20;
        patterns.push(`Sub-minimum statutory wage: ₹${dailyWage}/day is below state minimum wage guidelines`);
      }
    }

    if (fullText.includes('telegram') || fullText.includes('t.me/') || fullText.includes('bit.ly') || fullText.includes('tinyurl')) {
      score += 25;
      patterns.push('Off-Platform Redirection: Contains external Telegram/shortened URL links');
    }

    if (
      fullText.includes('data entry') ||
      fullText.includes('work from home') ||
      fullText.includes('earn 50000 sitting at home')
    ) {
      score += 30;
      patterns.push('Suspicious Classification: Misleading telecommuting / ML-spam keywords in trade platform');
    }

    return {
      flagged: score >= 30,
      score,
      patterns,
    };
  }

  // 5. Semantic AI Analysis using Gemini 3.8 Flash (with rule-engine fallback)
  public static async analyzeJobWithAI(
    title: string,
    description: string,
    wage: number,
    occupation: string
  ): Promise<{ flagged: boolean; confidence: number; explanation: string; detectedPatterns: string[] }> {
    try {
      if (!ai) {
        throw new Error('GEMINI_API_KEY not configured');
      }
      const prompt = `Analyze this Indian informal employment job posting for fraud, scam, advance-fee extortion, human trafficking indicators, or unrealistic bait wages:
Job Title: ${title}
Trade Occupation: ${occupation}
Offered Wage: ₹${wage}/day
Description: ${description}

Respond with a raw JSON object (no markdown backticks):
{
  "flagged": true/false,
  "confidence": 0.0 to 1.0,
  "explanation": "concise explanation in 1-2 sentences",
  "detectedPatterns": ["pattern 1", "pattern 2"]
}`;

      const res = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      const raw = (res.text || '{}').trim().replace(/^```json\s*|```$/g, '');
      const parsed = JSON.parse(raw);
      return {
        flagged: Boolean(parsed.flagged),
        confidence: Number(parsed.confidence) || 0.85,
        explanation: parsed.explanation || 'Analyzed by KaamSaathi Trust & Safety AI.',
        detectedPatterns: Array.isArray(parsed.detectedPatterns) ? parsed.detectedPatterns : [],
      };
    } catch (err) {
      logger.warn('AI job analysis fallback to rule engine', { metadata: { error: String(err) } });
      const rule = this.analyzeJobContent({ title, description, wageAmount: wage, occupation });
      return {
        flagged: rule.flagged,
        confidence: 0.8,
        explanation: rule.patterns.join('; ') || 'Standard verified job pattern.',
        detectedPatterns: rule.patterns,
      };
    }
  }

  // 6. Comprehensive Account Risk Evaluation backed by persistent queries
  public static async evaluateUserRisk(user: User): Promise<RiskAssessment> {
    const reasons: RiskFactor[] = [];
    let score = 0;

    const phoneAnalysis = this.analyzePhonePattern(user.phone);
    if (phoneAnalysis.isSuspicious) {
      score += 25;
      reasons.push({
        factor: 'Suspicious Mobile Pattern',
        points: 25,
        details: phoneAnalysis.reasons.join(', '),
        severity: 'medium',
      });
    }

    const dupCheck = await this.detectDuplicateAccounts(user.phone, user.id);
    if (dupCheck.isDuplicate) {
      const pts = dupCheck.duplicateCount > 2 ? 40 : 25;
      score += pts;
      reasons.push({
        factor: 'Duplicate Account Footprint',
        points: pts,
        details: `Linked to ${dupCheck.duplicateCount} existing accounts sharing privacy-preserving identifier hash`,
        severity: 'high',
      });
    }

    const { complaints } = await DbOperations.listComplaints({ actorRole: 'admin', limit: 200 });
    const accountComplaints = complaints.filter((c) => c.targetId === user.id || c.targetName === user.name);
    if (accountComplaints.length > 0) {
      const openCount = accountComplaints.filter((c) => c.status === 'submitted' || c.status === 'under_review').length;
      const actionCount = accountComplaints.filter((c) => c.status === 'action_taken').length;

      if (actionCount > 0) {
        score += 50;
        reasons.push({
          factor: 'Prior Enforcement Action',
          points: 50,
          details: `${actionCount} prior substantiated grievance actions on record`,
          severity: 'high',
        });
      } else if (openCount > 0) {
        const pts = Math.min(45, openCount * 20);
        score += pts;
        reasons.push({
          factor: 'Multiple Active Grievances',
          points: pts,
          details: `${openCount} open unresolved fraud or wage withholding grievances against this account`,
          severity: 'high',
        });
      }
    }

    if (user.role === 'employer') {
      const empProfile = await DbOperations.getEmployerProfile(user.id);
      if (!empProfile?.gstin) {
        score += 15;
        reasons.push({
          factor: 'Unverified Commercial Footprint',
          points: 15,
          details: 'Employer has not linked verified GSTIN or MCA corporate identifier',
          severity: 'low',
        });
      }

      const { entries: employerDiaries } = await DbOperations.listWorkDiaries({
        actorId: user.id,
        actorRole: 'employer',
        limit: 200,
      });
      const disputedDiaries = employerDiaries.filter((w) => w.status === 'disputed' || w.balancePending > 2000);
      if (disputedDiaries.length >= 2) {
        score += 30;
        reasons.push({
          factor: 'Unusual Wage Dispute Cluster',
          points: 30,
          details: `${disputedDiaries.length} work diary entries with high unresolved pending balances or worker disputes`,
          severity: 'high',
        });
      }
    }

    if (user.kycStatus === 'verified') {
      score = Math.max(0, score - 20);
      reasons.push({
        factor: 'Authorized KYC Verification Credit',
        points: -20,
        details: 'Identity verified via authorized DigiLocker/e-Shram gateway',
        severity: 'low',
      });
    }

    score = Math.min(100, Math.max(0, score));

    let tier: RiskTier = 'low';
    if (score >= 70) tier = 'critical';
    else if (score >= 45) tier = 'high';
    else if (score >= 20) tier = 'medium';

    return {
      entityId: user.id,
      entityType: user.role === 'employer' ? 'employer' : 'user',
      score,
      tier,
      reasons,
      evaluatedAt: new Date().toISOString(),
    };
  }

  // 7. Comprehensive Job Risk Evaluation backed by persistent queries
  public static async evaluateJobRisk(job: JobPosting): Promise<RiskAssessment> {
    const reasons: RiskFactor[] = [];
    let score = 0;

    const content = this.analyzeJobContent(job);
    if (content.flagged) {
      score += content.score;
      reasons.push({
        factor: 'Suspicious Job Listing Content',
        points: content.score,
        details: content.patterns.join('; '),
        severity: content.score > 35 ? 'high' : 'medium',
      });
    }

    const employer = await db.findUserById(job.employerId);
    if (employer) {
      const employerRisk = await this.evaluateUserRisk(employer);
      if (employerRisk.score > 40) {
        const inherited = Math.round(employerRisk.score * 0.4);
        score += inherited;
        reasons.push({
          factor: 'Employer Entity Risk Spillover',
          points: inherited,
          details: `Hiring entity has a Risk Score of ${employerRisk.score} (${employerRisk.tier.toUpperCase()})`,
          severity: employerRisk.tier === 'critical' ? 'high' : 'medium',
        });
      }
    }

    const { jobs: allJobs } = await DbOperations.listJobs({ actorRole: 'admin', limit: 200 });
    const duplicateJobs = allJobs.filter(
      (j) => j.id !== job.id && j.employerId === job.employerId && j.title.toLowerCase() === job.title.toLowerCase()
    );
    if (duplicateJobs.length >= 3) {
      score += 25;
      reasons.push({
        factor: 'Repeated Job Spammer',
        points: 25,
        details: `Employer posted ${duplicateJobs.length + 1} identical job postings in quick succession`,
        severity: 'medium',
      });
    }

    score = Math.min(100, Math.max(0, score));

    let tier: RiskTier = 'low';
    if (score >= 70) tier = 'critical';
    else if (score >= 45) tier = 'high';
    else if (score >= 20) tier = 'medium';

    return {
      entityId: job.id,
      entityType: 'job_posting',
      score,
      tier,
      reasons,
      evaluatedAt: new Date().toISOString(),
    };
  }
}
