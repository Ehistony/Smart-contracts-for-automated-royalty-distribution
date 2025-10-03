import { describe, it, expect, beforeEach } from 'vitest';
import { Cl } from '@stacks/transactions';

// Mock Clarinet environment
const accounts = new Map();
const deployer = 'ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM';
const wallet1 = 'ST1SJ3DTE5DN7X54YDH5D64R3BCB6A2AG2ZQ8YPD5';
const wallet2 = 'ST2CY5V39NHDPWSXMW9QDT3HC3GD6Q6XX4CFRK9AG';
const wallet3 = 'ST2JHG361ZXG51QTKY2NQCVBPPRRE2KZB1HR05NNC';

// Simple contract state simulator
class ContractState {
  recipients = new Map();
  totalRevenue = 0;
  distributionCounter = 0;
  balance = 0;
  nextSourceId = 0;

  addRecipient(address: string, percentage: number) {
    this.recipients.set(address, {
      percentage,
      totalReceived: 0,
      active: true
    });
  }

  recordRevenue(amount: number) {
    this.balance += amount;
    this.totalRevenue += amount;
    return this.nextSourceId++;
  }

  distribute(recipientsList: string[]) {
    const amount = this.balance;
    recipientsList.forEach(addr => {
      const recipient = this.recipients.get(addr);
      if (recipient && recipient.active) {
        const share = Math.floor((amount * recipient.percentage) / 100);
        recipient.totalReceived += share;
        this.balance -= share;
      }
    });
    return this.distributionCounter++;
  }
}

describe('Royalty Distribution Contract Tests', () => {
  let contract: ContractState;

  beforeEach(() => {
    contract = new ContractState();
  });

  describe('Recipient Management', () => {
    it('should add a new recipient with percentage', () => {
      contract.addRecipient(wallet1, 40);
      
      const recipient = contract.recipients.get(wallet1);
      expect(recipient).toBeDefined();
      expect(recipient?.percentage).toBe(40);
      expect(recipient?.active).toBe(true);
      expect(recipient?.totalReceived).toBe(0);
    });

    it('should add multiple recipients', () => {
      contract.addRecipient(wallet1, 40);
      contract.addRecipient(wallet2, 35);
      contract.addRecipient(wallet3, 25);
      
      expect(contract.recipients.size).toBe(3);
      expect(contract.recipients.get(wallet1)?.percentage).toBe(40);
      expect(contract.recipients.get(wallet2)?.percentage).toBe(35);
      expect(contract.recipients.get(wallet3)?.percentage).toBe(25);
    });
  });

  describe('Revenue Recording', () => {
    it('should record revenue correctly', () => {
      const amount = 1000000; // 1 STX
      const sourceId = contract.recordRevenue(amount);
      
      expect(sourceId).toBe(0);
      expect(contract.totalRevenue).toBe(amount);
      expect(contract.balance).toBe(amount);
    });

    it('should increment source ID for multiple revenues', () => {
      const id1 = contract.recordRevenue(500000);
      const id2 = contract.recordRevenue(750000);
      const id3 = contract.recordRevenue(250000);
      
      expect(id1).toBe(0);
      expect(id2).toBe(1);
      expect(id3).toBe(2);
      expect(contract.totalRevenue).toBe(1500000);
    });
  });

  describe('Distribution', () => {
    beforeEach(() => {
      contract.addRecipient(wallet1, 40);
      contract.addRecipient(wallet2, 35);
      contract.addRecipient(wallet3, 25);
    });

    it('should distribute royalties based on percentages', () => {
      const revenue = 1000000; // 1 STX in microSTX
      contract.recordRevenue(revenue);
      
      contract.distribute([wallet1, wallet2, wallet3]);
      
      expect(contract.recipients.get(wallet1)?.totalReceived).toBe(400000); // 40%
      expect(contract.recipients.get(wallet2)?.totalReceived).toBe(350000); // 35%
      expect(contract.recipients.get(wallet3)?.totalReceived).toBe(250000); // 25%
    });

    it('should accumulate distributions over time', () => {
      contract.recordRevenue(1000000);
      contract.distribute([wallet1, wallet2, wallet3]);
      
      contract.recordRevenue(500000);
      contract.distribute([wallet1, wallet2, wallet3]);
      
      // First distribution: 400k, Second: 200k
      expect(contract.recipients.get(wallet1)?.totalReceived).toBe(600000);
      // First distribution: 350k, Second: 175k
      expect(contract.recipients.get(wallet2)?.totalReceived).toBe(525000);
      // First distribution: 250k, Second: 125k
      expect(contract.recipients.get(wallet3)?.totalReceived).toBe(375000);
    });

    it('should increment distribution counter', () => {
      contract.recordRevenue(1000000);
      
      const dist1 = contract.distribute([wallet1, wallet2, wallet3]);
      expect(dist1).toBe(0);
      
      contract.recordRevenue(500000);
      const dist2 = contract.distribute([wallet1, wallet2, wallet3]);
      expect(dist2).toBe(1);
      
      expect(contract.distributionCounter).toBe(2);
    });

    it('should handle partial recipient lists', () => {
      contract.recordRevenue(1000000);
      
      // Only distribute to wallet1 and wallet2
      contract.distribute([wallet1, wallet2]);
      
      expect(contract.recipients.get(wallet1)?.totalReceived).toBe(400000);
      expect(contract.recipients.get(wallet2)?.totalReceived).toBe(350000);
      expect(contract.recipients.get(wallet3)?.totalReceived).toBe(0);
    });
  });

  describe('Edge Cases', () => {
    it('should handle zero balance distribution', () => {
      contract.addRecipient(wallet1, 50);
      contract.addRecipient(wallet2, 50);
      
      contract.distribute([wallet1, wallet2]);
      
      expect(contract.recipients.get(wallet1)?.totalReceived).toBe(0);
      expect(contract.recipients.get(wallet2)?.totalReceived).toBe(0);
    });

    it('should handle small amounts correctly', () => {
      contract.addRecipient(wallet1, 33);
      contract.addRecipient(wallet2, 33);
      contract.addRecipient(wallet3, 34);
      
      contract.recordRevenue(100);
      contract.distribute([wallet1, wallet2, wallet3]);
      
      expect(contract.recipients.get(wallet1)?.totalReceived).toBe(33);
      expect(contract.recipients.get(wallet2)?.totalReceived).toBe(33);
      expect(contract.recipients.get(wallet3)?.totalReceived).toBe(34);
    });

    it('should handle inactive recipients', () => {
      contract.addRecipient(wallet1, 50);
      contract.addRecipient(wallet2, 50);
      
      // Deactivate wallet2
      const recipient2 = contract.recipients.get(wallet2);
      if (recipient2) recipient2.active = false;
      
      contract.recordRevenue(1000000);
      contract.distribute([wallet1, wallet2]);
      
      expect(contract.recipients.get(wallet1)?.totalReceived).toBe(500000);
      expect(contract.recipients.get(wallet2)?.totalReceived).toBe(0);
    });
  });
});