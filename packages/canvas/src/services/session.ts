import { defineService } from '@bitakit/core';
import { createCanvasSession, type CanvasSession } from '../index.js';

export default defineService(({ onStop }): CanvasSession => {
  const session = createCanvasSession();
  onStop(session.stop);
  return { attach: session.attach, inspect: session.inspect };
});
