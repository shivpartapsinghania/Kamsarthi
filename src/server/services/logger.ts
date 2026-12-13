export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'SECURITY';

export interface StructuredLog {
  timestamp: string;
  level: LogLevel;
  message: string;
  context?: string;
  requestId?: string;
  actorId?: string;
  actorRole?: string;
  ip?: string;
  path?: string;
  method?: string;
  statusCode?: number;
  durationMs?: number;
  metadata?: Record<string, any>;
  stack?: string;
}

// In-memory ring buffer of recent structured logs for admin monitoring
const MAX_LOG_BUFFER = 500;
export const logBuffer: StructuredLog[] = [];

class Logger {
  private formatLog(log: StructuredLog): string {
    return JSON.stringify({
      timestamp: log.timestamp,
      level: log.level,
      message: log.message,
      context: log.context || 'App',
      ...(log.requestId && { requestId: log.requestId }),
      ...(log.actorId && { actorId: log.actorId }),
      ...(log.actorRole && { actorRole: log.actorRole }),
      ...(log.path && { path: log.path }),
      ...(log.method && { method: log.method }),
      ...(log.statusCode && { statusCode: log.statusCode }),
      ...(log.durationMs !== undefined && { durationMs: log.durationMs }),
      ...(log.metadata && { metadata: log.metadata }),
      ...(log.stack && { stack: log.stack }),
    });
  }

  private write(level: LogLevel, message: string, meta?: Partial<StructuredLog>) {
    const log: StructuredLog = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...meta,
    };

    logBuffer.unshift(log);
    if (logBuffer.length > MAX_LOG_BUFFER) {
      logBuffer.pop();
    }

    const output = this.formatLog(log);
    if (level === 'ERROR' || level === 'SECURITY') {
      console.error(output);
    } else if (level === 'WARN') {
      console.warn(output);
    } else {
      console.log(output);
    }
  }

  info(message: string, meta?: Partial<StructuredLog>) {
    this.write('INFO', message, meta);
  }

  warn(message: string, meta?: Partial<StructuredLog>) {
    this.write('WARN', message, meta);
  }

  error(message: string, error?: Error | any, meta?: Partial<StructuredLog>) {
    this.write('ERROR', message, {
      ...meta,
      stack: error?.stack || (typeof error === 'string' ? error : undefined),
    });
  }

  security(message: string, meta?: Partial<StructuredLog>) {
    this.write('SECURITY', message, meta);
  }

  getRecentLogs(limit = 100, level?: LogLevel): StructuredLog[] {
    if (level) {
      return logBuffer.filter((l) => l.level === level).slice(0, limit);
    }
    return logBuffer.slice(0, limit);
  }
}

export const logger = new Logger();
