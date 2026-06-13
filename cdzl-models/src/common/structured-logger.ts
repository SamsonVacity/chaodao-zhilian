import { ConsoleLogger, LogLevel } from '@nestjs/common';

interface LogEntry {
  level: string;
  message: string;
  context?: string;
  timestamp: string;
  pid: number;
  [key: string]: any;
}

/**
 * 结构化 JSON 日志器
 *
 * 环境变量：
 * - LOG_FORMAT: json | pretty (默认 pretty)
 * - LOG_LEVEL: error,warn,log,debug (默认 log)
 */
export class StructuredLogger extends ConsoleLogger {
  private readonly jsonMode: boolean;

  constructor(context?: string) {
    super(context || 'App');
    this.jsonMode = (process.env.LOG_FORMAT || 'pretty') === 'json';
  }

  log(message: any, context?: string, ...rest: any[]) {
    if (this.jsonMode) {
      this.writeJson('log', message, context, ...rest);
    } else {
      super.log(message, context, ...rest);
    }
  }

  error(message: any, stack?: string, context?: string, ...rest: any[]) {
    if (this.jsonMode) {
      const entry: LogEntry = {
        level: 'error',
        message: typeof message === 'string' ? message : JSON.stringify(message),
        context: context || this.context,
        timestamp: new Date().toISOString(),
        pid: process.pid,
      };
      if (stack) entry.stack = stack;
      process.stderr.write(JSON.stringify(entry) + '\n');
    } else {
      super.error(message, stack, context, ...rest);
    }
  }

  warn(message: any, context?: string, ...rest: any[]) {
    if (this.jsonMode) {
      this.writeJson('warn', message, context, ...rest);
    } else {
      super.warn(message, context, ...rest);
    }
  }

  debug(message: any, context?: string, ...rest: any[]) {
    if (this.jsonMode) {
      this.writeJson('debug', message, context, ...rest);
    } else {
      super.debug(message, context, ...rest);
    }
  }

  verbose(message: any, context?: string, ...rest: any[]) {
    if (this.jsonMode) {
      this.writeJson('verbose', message, context, ...rest);
    } else {
      super.verbose(message, context, ...rest);
    }
  }

  private writeJson(level: LogLevel, message: any, context?: string, ...rest: any[]) {
    const entry: LogEntry = {
      level,
      message: typeof message === 'string' ? message : JSON.stringify(message),
      context: context || this.context,
      timestamp: new Date().toISOString(),
      pid: process.pid,
    };
    if (rest.length > 0) {
      entry.stack = rest.length === 1 ? rest[0] : rest;
    }
    const output = JSON.stringify(entry) + '\n';
    if (level === 'error' || level === 'warn') {
      process.stderr.write(output);
    } else {
      process.stdout.write(output);
    }
  }
}
