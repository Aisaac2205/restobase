import { PATH_METADATA } from '@nestjs/common/constants';
import { Request, Response } from 'express';
import { AuthController } from './auth.controller';

const mockHandler = jest.fn();
jest.mock('better-auth/node', () => ({
  toNodeHandler: () => mockHandler,
}));
jest.mock('./auth.config', () => ({
  auth: {},
}));

describe('AuthController', () => {
  beforeEach(() => {
    mockHandler.mockReset();
    mockHandler.mockResolvedValue(undefined);
  });

  it('declares the Express 5 named wildcard route api/auth/{*path}', () => {
    const path = Reflect.getMetadata(
      PATH_METADATA,
      AuthController.prototype.handleAuth,
    );
    expect(path).toBe('api/auth/{*path}');
  });

  it('overwrites a client-supplied x-real-ip with Express req.ip', async () => {
    const controller = new AuthController();
    const req = {
      ip: '198.51.100.10',
      headers: { 'x-real-ip': '203.0.113.99' },
      socket: { remoteAddress: '10.0.0.2' },
    } as unknown as Request;
    const res = {} as Response;

    await controller.handleAuth(req, res);

    expect(req.headers['x-real-ip']).toBe('198.51.100.10');
    expect(mockHandler).toHaveBeenCalledWith(req, res);
  });
});
