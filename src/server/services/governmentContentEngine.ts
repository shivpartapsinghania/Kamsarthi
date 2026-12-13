/**
 * KaamSaathi AI - Government Information Centre & Official Feed Engine
 *
 * Features:
 * - Official RSS / Atom ingestion (PIB, Ministry of Labour, Karnataka Govt / KBOCWWB)
 * - Cryptographic duplicate detection via SHA-256 fingerprinting
 * - Permitted government domain allowlist verification (.gov.in, .nic.in, pib.gov.in, skillindiadigital.gov.in)
 * - Explicit publication date preservation (never fabricates dates or articles)
 * - Staleness tracking (>30 days threshold with proactive warning badges)
 * - Admin verification & correction workflows with persistent audit trail
 */

import crypto from 'crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import {
  GovernmentInfoItem,
  GovernmentCategory,
  NewsArticle,
  FeedSyncRun,
} from '../../types/index.ts';
import { config, OfficialFeedConfig } from '../config/env.ts';
import { db } from '../database/db.ts';
import { DbOperations } from '../database/operations.ts';
import { logger } from './logger.ts';

const VERIFIED_SOURCE_DOMAINS = [
  'gov.in',
  'nic.in',
  'pib.gov.in',
  'labour.gov.in',
  'eshram.gov.in',
  'maandhan.in',
  'kbocwwb.karnataka.gov.in',
  'karnataka.gov.in',
  'ncs.gov.in',
  'skillindiadigital.gov.in',
  'nsdcindia.org',
  'dgfasli.gov.in',
  'bharatskills.gov.in',
  'financialservices.gov.in',
  'digitalindia.gov.in',
  'pmvishwakarma.gov.in',
  'npci.org.in',
];

const MAX_FEED_BYTES = 1_000_000;
const MAX_FEED_REDIRECTS = 3;

function isPublicIpv4(ip: string): boolean {
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = octets;
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 0) ||
    (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51) || (a === 203 && b === 0));
}

function isPublicIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isPublicIpv4(ip);
  if (family !== 6) return false;
  const value = ip.toLowerCase();
  return (value.startsWith('2') || value.startsWith('3')) && !value.startsWith('2001:db8:');
}

async function assertPublicFeedDestination(url: URL): Promise<void> {
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Feed URL must use HTTPS without embedded credentials.');
  const source = GovernmentContentEngine.verifySourceUrl(url.toString());
  if (!source.isVerified) throw new Error(`Feed host is not on the official source allowlist: ${source.domain}`);
  const records = await dns.lookup(url.hostname, { all: true, verbatim: true });
  if (!records.length || records.some((record) => !isPublicIp(record.address))) throw new Error('Feed host resolves to a non-public or unsupported IP address.');
}

function decodeXmlText(raw: string): string {
  return raw
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(regex);
  return match ? decodeXmlText(match[1]) : '';
}

function extractAtomLink(block: string): string {
  const hrefMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (hrefMatch) return hrefMatch[1].trim();
  return extractTag(block, 'link');
}

export class GovernmentContentEngine {
  /**
   * Generates a deterministic SHA-256 checksum for duplicate detection
   */
  public static calculateChecksum(title: string, sourceUrl: string): string {
    const normalizedTitle = title.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedUrl = sourceUrl.trim().toLowerCase();
    return crypto
      .createHash('sha256')
      .update(`${normalizedTitle}:${normalizedUrl}`)
      .digest('hex');
  }

  /**
   * Verifies if a source URL originates from an authorized government or institutional domain
   */
  public static verifySourceUrl(url: string): { isVerified: boolean; domain: string } {
    try {
      const parsed = new URL(url);
      // Published worker guidance must use HTTPS; YouTube/social domains are
      // intentionally not treated as government verification sources.
      if (parsed.protocol !== 'https:') {
        return { isVerified: false, domain: 'invalid-protocol' };
      }
      const hostname = parsed.hostname.toLowerCase();
      const isVerified = VERIFIED_SOURCE_DOMAINS.some(
        (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
      );
      return { isVerified, domain: hostname };
    } catch {
      return { isVerified: false, domain: 'unknown' };
    }
  }

  /**
   * Evaluates if a government information record is stale (>30 days without verification)
   */
  public static evaluateStaleness(lastVerifiedAt: string, maxDays = 30): { isStale: boolean; stalenessDays: number } {
    try {
      const verifiedTime = new Date(lastVerifiedAt).getTime();
      if (isNaN(verifiedTime)) return { isStale: true, stalenessDays: 999 };
      const diffMs = Date.now() - verifiedTime;
      const stalenessDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
      return { isStale: stalenessDays > maxDays, stalenessDays };
    } catch {
      return { isStale: true, stalenessDays: 999 };
    }
  }

  /**
   * Formats YouTube Data API video metadata with original link and embedded safety notes
   */
  public static formatVideoMetadata(videoId: string, channelTitle: string, duration: string, safetyModule?: string) {
    return {
      videoId,
      youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
      channelTitle,
      duration,
      thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
      safetyModule,
    };
  }

  /**
   * Retrieves government information items from persistent database with filtering
   */
  public static async getItems(filters: {
    category?: GovernmentCategory;
    state?: string;
    occupation?: string;
    language?: 'en' | 'hi' | 'kn';
    search?: string;
    staleOnly?: boolean;
    status?: string;
  }): Promise<GovernmentInfoItem[]> {
    const items = await DbOperations.listGovernmentInfoItems(filters);
    return items.map((item) => {
      const { isStale, stalenessDays } = this.evaluateStaleness(item.lastVerifiedAt);
      return { ...item, isStale, stalenessDays };
    });
  }

  /**
   * Finds a specific item by ID from persistent storage
   */
  public static async getItemById(id: string): Promise<GovernmentInfoItem | undefined> {
    const item = await DbOperations.getGovernmentInfoItemById(id);
    if (!item) return undefined;
    const { isStale, stalenessDays } = this.evaluateStaleness(item.lastVerifiedAt);
    return { ...item, isStale, stalenessDays };
  }

  /**
   * Admin 1-click verification of government scheme / circular
   */
  public static async verifyItem(itemId: string, adminId: string, ipAddress = '127.0.0.1'): Promise<GovernmentInfoItem> {
    const item = await DbOperations.getGovernmentInfoItemById(itemId);
    if (!item) {
      throw new Error(`Government information item with ID ${itemId} not found`);
    }

    const sourceCheck = this.verifySourceUrl(item.officialSourceUrl);
    if (!sourceCheck.isVerified) throw new Error('Cannot verify this government item: source URL is not on the HTTPS official-source allowlist.');
    const now = new Date().toISOString();
    const updated: GovernmentInfoItem = {
      ...item,
      lastVerifiedAt: now,
      isStale: false,
      stalenessDays: 0,
      verifiedByAdminId: adminId,
      status: 'active',
    };

    await DbOperations.saveGovernmentInfoItem(updated, {
      id: `log_gov_verify_${Date.now()}`,
      timestamp: now,
      actorId: adminId,
      actorRole: 'admin',
      action: 'GOVT_SCHEME_VERIFIED',
      details: `Admin verified government item "${item.title}" [${item.id}]. Freshness renewed.`,
      ipAddress,
    });

    logger.info('Government item verified by admin', {
      context: 'GovernmentContentEngine',
      actorId: adminId,
      metadata: { itemId },
    });
    return updated;
  }

  /**
   * Admin correction of scheme details, eligibility, or official source link
   */
  public static async correctItem(
    itemId: string,
    updates: Partial<GovernmentInfoItem>,
    adminId: string,
    correctionNotes: string,
    ipAddress = '127.0.0.1'
  ): Promise<GovernmentInfoItem> {
    const existing = await DbOperations.getGovernmentInfoItemById(itemId);
    if (!existing) {
      throw new Error(`Government information item with ID ${itemId} not found`);
    }

    if (!correctionNotes.trim()) throw new Error('Correction notes are required for the audit trail.');
    const newTitle = updates.title || existing.title;
    const newUrl = updates.officialSourceUrl || existing.officialSourceUrl;
    const { isVerified, domain } = this.verifySourceUrl(newUrl);
    if (!isVerified) throw new Error('Corrected source must be HTTPS on the official-source allowlist.');
    if (updates.publishedDate && Number.isNaN(Date.parse(updates.publishedDate))) throw new Error('Published date must be a valid date supplied by the official source.');

    const checksum = this.calculateChecksum(newTitle, newUrl);
    const now = new Date().toISOString();

    const updated: GovernmentInfoItem = {
      ...existing,
      ...updates,
      title: newTitle,
      officialSourceUrl: newUrl,
      sourceDomain: domain,
      isVerifiedGovtSource: isVerified,
      duplicateChecksum: checksum,
      lastVerifiedAt: now,
      isStale: false,
      stalenessDays: 0,
      verifiedByAdminId: adminId,
      adminCorrectionNotes: correctionNotes,
      status: 'active',
    };

    await DbOperations.saveGovernmentInfoItem(updated, {
      id: `log_gov_corr_${Date.now()}`,
      timestamp: now,
      actorId: adminId,
      actorRole: 'admin',
      action: 'GOVT_SCHEME_CORRECTED',
      details: `Admin corrected government item "${updated.title}" [${updated.id}]. Reason: ${correctionNotes}`,
      ipAddress,
    });

    logger.info('Government item updated with corrections', {
      context: 'GovernmentContentEngine',
      actorId: adminId,
      metadata: { itemId, correctionNotes },
    });
    return updated;
  }

  /**
   * Creates a new verified government item with duplicate detection
   */
  public static async createItem(
    data: Omit<GovernmentInfoItem, 'id' | 'duplicateChecksum' | 'isStale' | 'stalenessDays'>,
    adminId: string,
    ipAddress = '127.0.0.1'
  ): Promise<GovernmentInfoItem> {
    if (!data.publishedDate || Number.isNaN(Date.parse(data.publishedDate))) throw new Error('A valid publication date from the official source is required; the system will not invent one.');
    const checksum = this.calculateChecksum(data.title, data.officialSourceUrl);
    const currentItems = await DbOperations.listGovernmentInfoItems({});

    const existing = currentItems.find((i) => i.duplicateChecksum === checksum);
    if (existing) {
      throw new Error(`Duplicate entry detected! Item "${existing.title}" already exists with checksum ${checksum}.`);
    }

    const { isVerified, domain } = this.verifySourceUrl(data.officialSourceUrl);
    if (!isVerified) {
      throw new Error(`Source URL domain "${domain}" is not on the authorized government allowlist.`);
    }

    const now = new Date().toISOString();
    const newItem: GovernmentInfoItem = {
      ...data,
      id: `gov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      duplicateChecksum: checksum,
      sourceDomain: domain,
      isVerifiedGovtSource: isVerified,
      publishedDate: data.publishedDate,
      lastVerifiedAt: data.lastVerifiedAt || now,
      isStale: false,
      stalenessDays: 0,
      verifiedByAdminId: adminId,
      status: 'active',
    };

    await DbOperations.saveGovernmentInfoItem(newItem, {
      id: `log_gov_create_${Date.now()}`,
      timestamp: now,
      actorId: adminId,
      actorRole: 'admin',
      action: 'GOVT_SCHEME_PUBLISHED',
      details: `New government circular published: "${newItem.title}" [${newItem.id}] in category "${newItem.category}".`,
      ipAddress,
    });

    logger.info('New verified government item created', {
      context: 'GovernmentContentEngine',
      actorId: adminId,
      metadata: { id: newItem.id, title: newItem.title },
    });
    return newItem;
  }

  /**
   * Parses official RSS 2.0 or Atom XML feed preserving exact original publication dates
   * and validating source domains against the official government allowlist.
   */
  public static parseOfficialFeedXml(
    xmlText: string,
    feedConfig: OfficialFeedConfig
  ): { articles: NewsArticle[]; rejectedCount: number } {
    const articles: NewsArticle[] = [];
    let rejectedCount = 0;

    const rssBlocks = [...xmlText.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
    const atomBlocks = [...xmlText.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map((m) => m[1]);
    const blocks = rssBlocks.length > 0 ? rssBlocks : atomBlocks;

    for (const block of blocks) {
      const headline = extractTag(block, 'title');
      const link = extractAtomLink(block);
      const summary =
        extractTag(block, 'description') ||
        extractTag(block, 'summary') ||
        extractTag(block, 'content') ||
        headline;
      const rawDate =
        extractTag(block, 'pubDate') ||
        extractTag(block, 'dc:date') ||
        extractTag(block, 'published') ||
        extractTag(block, 'updated');

      if (!headline || !link || !rawDate) {
        rejectedCount++;
        continue;
      }

      const parsedTime = Date.parse(rawDate);
      if (isNaN(parsedTime)) {
        rejectedCount++;
        continue;
      }

      const urlCheck = this.verifySourceUrl(link);
      if (!urlCheck.isVerified) {
        rejectedCount++;
        continue;
      }

      const checksum = this.calculateChecksum(headline, link);
      articles.push({
        id: `news_${checksum.slice(0, 12)}`,
        headline,
        summary: summary.slice(0, 600),
        category: feedConfig.category,
        source: feedConfig.name,
        sourceUrl: link,
        publishedAt: new Date(parsedTime).toISOString(),
        state: feedConfig.state,
        isOfficialPib: feedConfig.isOfficialPib,
        duplicateChecksum: checksum,
        verificationStatus: 'pending_admin_review',
      });
    }

    return { articles, rejectedCount };
  }

  private static async fetchFeedWithRetry(initialUrl: string, retries = 2): Promise<string> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        let currentUrl = new URL(initialUrl);
        let response: Response | undefined;
        for (let redirect = 0; redirect <= MAX_FEED_REDIRECTS; redirect++) {
          await assertPublicFeedDestination(currentUrl);
          response = await fetch(currentUrl, { signal: controller.signal, redirect: 'manual', headers: {
            Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
            'User-Agent': 'KaamSaathiAI-OfficialFeedIngestor/1.0',
          }});
          if ([301, 302, 303, 307, 308].includes(response.status)) {
            const location = response.headers.get('location');
            if (!location || redirect === MAX_FEED_REDIRECTS) throw new Error('Feed redirect is missing a location or exceeds the redirect limit.');
            currentUrl = new URL(location, currentUrl);
            continue;
          }
          break;
        }
        if (!response || !response.ok) throw new Error(`Feed request failed with HTTP ${response?.status ?? 'unknown'}.`);
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (contentType && !/(rss|atom|xml|text\/plain)/.test(contentType)) throw new Error(`Unexpected feed content type: ${contentType.slice(0, 100)}`);
        const declaredLength = Number(response.headers.get('content-length') || 0);
        if (declaredLength > MAX_FEED_BYTES) throw new Error('Feed response exceeds the 1 MB size limit.');
        if (!response.body) throw new Error('Feed response body is empty.');
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let totalBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_FEED_BYTES) { await reader.cancel(); throw new Error('Feed response exceeds the 1 MB size limit.'); }
          chunks.push(value);
        }
        const merged = new Uint8Array(totalBytes);
        let offset = 0;
        for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
        return new TextDecoder('utf-8', { fatal: false }).decode(merged);
      } catch (err) {
        lastError = err;
        if (attempt < retries) await new Promise((r) => setTimeout(r, 300 * Math.pow(3, attempt)));
      } finally { clearTimeout(timeout); }
    }
    throw lastError;
  }

  /**
   * Synchronizes official RSS/Atom feeds with duplicate detection & error tracking.
   * Never fabricates fallback news articles when feeds are disabled or unreachable.
   */
  public static async syncOfficialNewsFeeds(feedsOverride?: OfficialFeedConfig[]): Promise<{
    status: 'synced' | 'integration_pending' | 'failed';
    insertedCount: number;
    duplicatesSkipped: number;
    runs: FeedSyncRun[];
    message: string;
  }> {
    const now = new Date().toISOString();
    const configuredFeeds = feedsOverride ?? config.feeds.configuredFeeds;
    const isLiveEnabled = Boolean(feedsOverride) || config.feeds.enableLiveFetch;

    if (!isLiveEnabled || configuredFeeds.length === 0) {
      const pendingRun: FeedSyncRun = {
        id: `fsr_${Date.now()}_pending`,
        feedKey: 'official_govt_rss',
        feedName: 'PIB / Ministry of Labour / Karnataka BOCW Feeds',
        status: 'integration_pending',
        itemsFetched: 0,
        itemsInserted: 0,
        duplicatesSkipped: 0,
        errorMessage: !isLiveEnabled
          ? 'ENABLE_LIVE_GOVT_FEEDS is disabled. No live RSS fetch executed.'
          : 'GOVT_NEWS_FEEDS_JSON has no configured official feed URLs.',
        syncedAt: now,
      };
      await DbOperations.recordFeedSyncRun(pendingRun);
      return {
        status: 'integration_pending',
        insertedCount: 0,
        duplicatesSkipped: 0,
        runs: [pendingRun],
        message: pendingRun.errorMessage!,
      };
    }

    const runs: FeedSyncRun[] = [];
    let totalInserted = 0;
    let totalSkipped = 0;
    let hadFailure = false;

    for (const feed of configuredFeeds) {
      const urlCheck = this.verifySourceUrl(feed.url);
      if (!urlCheck.isVerified) {
        const blockedRun: FeedSyncRun = {
          id: `fsr_${Date.now()}_${feed.key}`,
          feedKey: feed.key,
          feedName: feed.name,
          feedUrl: feed.url,
          status: 'failed',
          itemsFetched: 0,
          itemsInserted: 0,
          duplicatesSkipped: 0,
          errorMessage: `Blocked feed URL domain "${urlCheck.domain}" — not an authorized government domain.`,
          syncedAt: new Date().toISOString(),
        };
        hadFailure = true;
        await DbOperations.recordFeedSyncRun(blockedRun);
        runs.push(blockedRun);
        continue;
      }

      try {
        const xmlText = await this.fetchFeedWithRetry(feed.url);
        const { articles } = this.parseOfficialFeedXml(xmlText, feed);
        const { insertedCount, duplicatesSkipped } = await DbOperations.insertNewsArticlesDedup(articles);

        totalInserted += insertedCount;
        totalSkipped += duplicatesSkipped;

        const run: FeedSyncRun = {
          id: `fsr_${Date.now()}_${feed.key}`,
          feedKey: feed.key,
          feedName: feed.name,
          feedUrl: feed.url,
          status: 'synced',
          itemsFetched: articles.length,
          itemsInserted: insertedCount,
          duplicatesSkipped,
          syncedAt: new Date().toISOString(),
        };
        await DbOperations.recordFeedSyncRun(run);
        runs.push(run);
      } catch (err: any) {
        hadFailure = true;
        const failRun: FeedSyncRun = {
          id: `fsr_${Date.now()}_${feed.key}`,
          feedKey: feed.key,
          feedName: feed.name,
          feedUrl: feed.url,
          status: 'failed',
          itemsFetched: 0,
          itemsInserted: 0,
          duplicatesSkipped: 0,
          errorMessage: err?.message || 'RSS fetch failed',
          syncedAt: new Date().toISOString(),
        };
        logger.error(`Official feed sync failed for ${feed.name}`, err, {
          context: 'GovernmentContentEngine',
        });
        await DbOperations.recordFeedSyncRun(failRun);
        runs.push(failRun);
      }
    }

    if (totalInserted > 0) {
      await db.appendAuditLog({
        id: `log_rss_sync_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: 'system_cron_worker',
        actorRole: 'admin',
        action: 'OFFICIAL_NEWS_RSS_INGESTED',
        details: `Ingested ${totalInserted} new official items (${totalSkipped} duplicates skipped) queued for admin review.`,
        ipAddress: '127.0.0.1',
      });
    }

    return {
      status: hadFailure && totalInserted === 0 ? 'failed' : 'synced',
      insertedCount: totalInserted,
      duplicatesSkipped: totalSkipped,
      runs,
      message: `Synced ${configuredFeeds.length} official feed(s): ${totalInserted} inserted, ${totalSkipped} duplicates skipped.`,
    };
  }

  public static async verifyNewsArticle(
    articleId: string,
    adminId: string,
    status: 'verified' | 'rejected',
    ipAddress = '127.0.0.1'
  ): Promise<NewsArticle | null> {
    return await DbOperations.verifyNewsArticle(articleId, adminId, status, ipAddress);
  }

  /**
   * Refreshes staleness flags across persisted Government Information Centre items.
   */
  public static async runScheduledSync(actorId = 'system_cron_worker'): Promise<{
    syncedAt: string;
    totalRecords: number;
    staleCount: number;
    verifiedGovtSourceCount: number;
    syncSummary: string;
  }> {
    const now = new Date().toISOString();
    const items = await DbOperations.listGovernmentInfoItems({});
    let staleCount = 0;
    let verifiedCount = 0;

    for (const item of items) {
      const { isStale, stalenessDays } = this.evaluateStaleness(item.lastVerifiedAt);
      if (isStale) staleCount++;
      if (item.isVerifiedGovtSource) verifiedCount++;

      if (item.isStale !== isStale || item.stalenessDays !== stalenessDays) {
        await DbOperations.saveGovernmentInfoItem({
          ...item,
          isStale,
          stalenessDays,
        });
      }
    }

    const summary = `Government info centre staleness evaluation completed at ${now}. Evaluated ${items.length} records; ${verifiedCount} authorized sources confirmed; ${staleCount} flagged (>30 days unverified).`;

    await db.appendAuditLog({
      id: `log_sync_${Date.now()}`,
      timestamp: now,
      actorId,
      actorRole: 'admin',
      action: 'GOVT_FEED_BACKGROUND_SYNC',
      details: summary,
      ipAddress: '127.0.0.1',
    });

    logger.info(summary, { context: 'GovernmentContentEngine' });

    return {
      syncedAt: now,
      totalRecords: items.length,
      staleCount,
      verifiedGovtSourceCount: verifiedCount,
      syncSummary: summary,
    };
  }
}
