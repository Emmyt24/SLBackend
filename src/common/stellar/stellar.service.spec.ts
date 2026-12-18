import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { Networks, BASE_FEE, Keypair, TransactionBuilder, Contract, SorobanRpc, scValToNative, xdr } from '@stellar/stellar-sdk';

jest.mock('@stellar/stellar-sdk', () => {
  const actual = jest.requireActual('@stellar/stellar-sdk');
  const isSimulationError = jest.fn();
  const isSimulationSuccess = jest.fn();
  const getTransactionStatus = jest.fn();

  const serverInstance = {
    getLatestLedger: jest.fn(),
    getEvents: jest.fn(),
    simulateTransaction: jest.fn(),
    getTransaction: jest.fn(),
  };

  const Server = jest.fn(() => serverInstance);

  const ContractMock = jest.fn().mockImplementation(() => ({
    call: jest.fn(),
  }));

  const TransactionBuilderMock = jest.fn().mockImplementation(() => ({
    addOperation: jest.fn().mockReturnThis(),
    setTimeout: jest.fn().mockReturnThis(),
    build: jest.fn().mockReturnValue({ sign: jest.fn(), toXDR: jest.fn() }),
  }));

  const KeypairMock = {
    random: jest.fn(() => ({ publicKey: jest.fn(() => 'GPUBLICKEY'), secret: jest.fn(() => 'SSECRET') })),
    fromSecret: jest.fn(() => ({ publicKey: jest.fn(() => 'GPUBLICKEY'), secret: jest.fn(() => 'SSECRET') })),
  };

  return {
    ...actual,
    SorobanRpc: {
      ...actual.SorobanRpc,
      Server,
      Api: {
        ...actual.SorobanRpc?.Api,
        isSimulationError,
        isSimulationSuccess,
        GetTransactionStatus: {
          SUCCESS: 'SUCCESS',
          FAILED: 'FAILED',
          NOT_FOUND: 'NOT_FOUND',
        },
      },
    },
    Contract: ContractMock,
    TransactionBuilder: TransactionBuilderMock,
    Keypair: KeypairMock,
    scValToNative: jest.fn(),
    xdr: actual.xdr,
    Networks: actual.Networks,
    BASE_FEE: actual.BASE_FEE,
    __mocks: {
      serverInstance,
      isSimulationError,
      isSimulationSuccess,
      getTransactionStatus,
      ContractMock,
      TransactionBuilderMock,
      KeypairMock,
    },
  };
});

import { StellarService } from './stellar.service';

const sdkMock = jest.requireMock('@stellar/stellar-sdk') as any;
const { serverInstance, isSimulationError, isSimulationSuccess, getTransactionStatus } = sdkMock.__mocks;

describe('StellarService', () => {
  let service: StellarService;
  let configService: { get: jest.Mock };

  const RPC_URL = 'https://soroban-testnet.stellar.org';
  const CONTRACT_ID = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';

  const buildModule = async (network: string) => {
    configService = {
      get: jest.fn((key: string) => {
        switch (key) {
          case 'STELLAR_RPC_URL':
            return RPC_URL;
          case 'STELLAR_NETWORK':
            return network;
          case 'SOROBANLARD_CONTRACT_ID':
            return CONTRACT_ID;
          default:
            return undefined;
        }
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StellarService,
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<StellarService>(StellarService);
    return module;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'verbose').mockImplementation(() => undefined);

    await buildModule('TESTNET');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('onModuleInit', () => {
    it('selects Networks.TESTNET when STELLAR_NETWORK is TESTNET', async () => {
      await buildModule('TESTNET');
      service.onModuleInit();

      expect(service.getNetworkPassphrase()).toBe(Networks.TESTNET);
      expect(service.getClient()).toBe(serverInstance);
      expect(service.getContractId()).toBe(CONTRACT_ID);
      expect(sdkMock.SorobanRpc.Server).toHaveBeenCalledWith(RPC_URL);
    });

    it('selects Networks.PUBLIC when STELLAR_NETWORK is PUBLIC', async () => {
      await buildModule('PUBLIC');
      service.onModuleInit();

      expect(service.getNetworkPassphrase()).toBe(Networks.PUBLIC);
      expect(service.getClient()).toBe(serverInstance);
      expect(service.getContractId()).toBe(CONTRACT_ID);
    });

    it('defaults to Networks.TESTNET for unknown network values', async () => {
      await buildModule('UNKNOWN');
      service.onModuleInit();

      expect(service.getNetworkPassphrase()).toBe(Networks.TESTNET);
    });
  });

  describe('getLatestLedger', () => {
    beforeEach(() => {
      service.onModuleInit();
    });

    it('returns the latest ledger sequence on success', async () => {
      serverInstance.getLatestLedger.mockResolvedValue({ sequence: 12345 });

      const result = await service.getLatestLedger();

      expect(result).toBe(12345);
      expect(serverInstance.getLatestLedger).toHaveBeenCalledTimes(1);
    });

    it('retries with backoff before succeeding', async () => {
      jest.useFakeTimers();
      serverInstance.getLatestLedger
        .mockRejectedValueOnce(new Error('rpc down'))
        .mockRejectedValueOnce(new Error('rpc down'))
        .mockResolvedValueOnce({ sequence: 999 });

      const promise = service.getLatestLedger();

      await jest.runAllTimersAsync();

      await expect(promise).resolves.toBe(999);
      expect(serverInstance.getLatestLedger).toHaveBeenCalledTimes(3);

      jest.useRealTimers();
    });

    it('rethrows after maxAttempts are exhausted', async () => {
      jest.useFakeTimers();
      serverInstance.getLatestLedger.mockRejectedValue(new Error('rpc down'));

      const promise = service.getLatestLedger();
      const assertion = expect(promise).rejects.toThrow('rpc down');

      await jest.runAllTimersAsync();
      await assertion;

      expect(serverInstance.getLatestLedger).toHaveBeenCalledTimes(3);

      jest.useRealTimers();
    });
  });

  describe('fetchContractEvents', () => {
    beforeEach(() => {
      service.onModuleInit();
    });

    it('returns result.events on success', async () => {
      const events = [{ id: '1' }, { id: '2' }];
      serverInstance.getEvents.mockResolvedValue({ events });

      const result = await service.fetchContractEvents();

      expect(result).toEqual(events);
      expect(serverInstance.getEvents).toHaveBeenCalled();
    });

    it('returns an empty array when the RPC call fails', async () => {
      serverInstance.getEvents.mockRejectedValue(new Error('rpc failure'));

      const result = await service.fetchContractEvents();

      expect(result).toEqual([]);
    });
  });

  describe('simulateCall', () => {
    beforeEach(() => {
      service.onModuleInit();
    });

    it('returns the decoded native value on simulation success', async () => {
      const decoded = { ok: true };
      isSimulationSuccess.mockReturnValue(true);
      isSimulationError.mockReturnValue(false);
      serverInstance.simulateTransaction.mockResolvedValue({ result: { retval: 'scval' } });
      (sdkMock.scValToNative as jest.Mock).mockReturnValue(decoded);

      const result = await service.simulateCall('someMethod', []);

      expect(result).toEqual(decoded);
      expect(sdkMock.scValToNative).toHaveBeenCalledWith('scval');
    });

    it('throws on simulation error', async () => {
      isSimulationSuccess.mockReturnValue(false);
      isSimulationError.mockReturnValue(true);
      serverInstance.simulateTransaction.mockResolvedValue({ error: 'simulation failed' });

      await expect(service.simulateCall('someMethod', [])).rejects.toThrow();
    });

    it('rethrows after retries are exhausted', async () => {
      jest.useFakeTimers();
      isSimulationSuccess.mockReturnValue(false);
      isSimulationError.mockReturnValue(true);
      serverInstance.simulateTransaction.mockResolvedValue({ error: 'simulation failed' });

      const promise = service.simulateCall('someMethod', []);
      const assertion = expect(promise).rejects.toThrow();

      await jest.runAllTimersAsync();
      await assertion;

      expect(serverInstance.simulateTransaction).toHaveBeenCalledTimes(3);

      jest.useRealTimers();
    });
  });

  describe('isEnrolledOnChain', () => {
    beforeEach(() => {
      service.onModuleInit();
    });

    it('returns true when the contract reports enrollment', async () => {
      isSimulationSuccess.mockReturnValue(true);
      isSimulationError.mockReturnValue(false);
      serverInstance.simulateTransaction.mockResolvedValue({ result: { retval: 'scval' } });
      (sdkMock.scValToNative as jest.Mock).mockReturnValue(true);

      const result = await service.isEnrolledOnChain('GADDRESS');

      expect(result).toBe(true);
    });

    it('returns false when the contract reports not enrolled', async () => {
      isSimulationSuccess.mockReturnValue(true);
      isSimulationError.mockReturnValue(false);
      serverInstance.simulateTransaction.mockResolvedValue({ result: { retval: 'scval' } });
      (sdkMock.scValToNative as jest.Mock).mockReturnValue(false);

      const result = await service.isEnrolledOnChain('GADDRESS');

      expect(result).toBe(false);
    });

    it('swallows errors and returns false', async () => {
      serverInstance.simulateTransaction.mockRejectedValue(new Error('boom'));

      const result = await service.isEnrolledOnChain('GADDRESS');

      expect(result).toBe(false);
    });
  });

  describe('verifyCertificateOnChain', () => {
    beforeEach(() => {
      service.onModuleInit();
    });

    it('returns true when the certificate is valid', async () => {
      isSimulationSuccess.mockReturnValue(true);
      isSimulationError.mockReturnValue(false);
      serverInstance.simulateTransaction.mockResolvedValue({ result: { retval: 'scval' } });
      (sdkMock.scValToNative as jest.Mock).mockReturnValue(true);

      const result = await service.verifyCertificateOnChain('cert-1');

      expect(result).toBe(true);
    });

    it('returns false when the certificate is invalid', async () => {
      isSimulationSuccess.mockReturnValue(true);
      isSimulationError.mockReturnValue(false);
      serverInstance.simulateTransaction.mockResolvedValue({ result: { retval: 'scval' } });
      (sdkMock.scValToNative as jest.Mock).mockReturnValue(false);

      const result = await service.verifyCertificateOnChain('cert-1');

      expect(result).toBe(false);
    });

    it('swallows errors and returns false', async () => {
      serverInstance.simulateTransaction.mockRejectedValue(new Error('boom'));

      const result = await service.verifyCertificateOnChain('cert-1');

      expect(result).toBe(false);
    });
  });

  describe('getTransactionStatus', () => {
    beforeEach(() => {
      service.onModuleInit();
    });

    it('maps SUCCESS to successful: true', async () => {
      getTransactionStatus.mockReturnValue('SUCCESS');
      serverInstance.getTransaction.mockResolvedValue({ status: 'SUCCESS' });

      const result = await service.getTransactionStatus('tx-hash');

      expect(result).toEqual(expect.objectContaining({ successful: true }));
    });

    it('maps non-SUCCESS statuses to successful: false', async () => {
      getTransactionStatus.mockReturnValue('FAILED');
      serverInstance.getTransaction.mockResolvedValue({ status: 'FAILED' });

      const result = await service.getTransactionStatus('tx-hash');

      expect(result).toEqual(expect.objectContaining({ successful: false }));
    });

    it('returns null on RPC failure', async () => {
      serverInstance.getTransaction.mockRejectedValue(new Error('rpc failure'));

      const result = await service.getTransactionStatus('tx-hash');

      expect(result).toBeNull();
    });
  });

  describe('stroopsToUsdc and usdcToStroops', () => {
    it('round-trips zero', () => {
      const stroops = service.usdcToStroops(0);
      expect(service.stroopsToUsdc(stroops)).toBe(0);
    });

    it('round-trips fractional values', () => {
      const stroops = service.usdcToStroops(1.5);
      expect(service.stroopsToUsdc(stroops)).toBeCloseTo(1.5, 7);
    });

    it('round-trips large bigint values', () => {
      const large = 1_000_000_000_000n;
      const usdc = service.stroopsToUsdc(large);
      const back = service.usdcToStroops(usdc);
      expect(back).toBe(large);
    });

    it('respects the decimals argument', () => {
      const stroops = service.usdcToStroops(1, 6);
      expect(stroops).toBe(1_000_000n);
      expect(service.stroopsToUsdc(stroops, 6)).toBe(1);
    });
  });
});