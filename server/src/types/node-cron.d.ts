declare module 'node-cron' {
  export interface ScheduledTask {
    start(): void;
    stop(): void;
  }
  export interface ScheduleOptions {
    scheduled?: boolean;
    timezone?: string;
  }
  export function schedule(
    cronExpression: string,
    func: () => void,
    options?: ScheduleOptions
  ): ScheduledTask;
}
