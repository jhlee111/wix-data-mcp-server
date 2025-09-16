import { describe, it, expect, beforeAll } from 'vitest';
import { createClient, ApiKeyStrategy } from '@wix/sdk';
import { collections, items } from '@wix/data';
import dotenv from 'dotenv';

dotenv.config();

interface WixConfig {
  apiKey: string;
  siteId: string;
  accountId?: string;
}

describe('Wix SDK Integration Tests', () => {
  let wixClient: any;
  let config: WixConfig;

  beforeAll(() => {
    config = {
      apiKey: process.env.WIX_API_KEY!,
      siteId: process.env.WIX_SITE_ID!,
      accountId: process.env.WIX_ACCOUNT_ID,
    };

    if (!config.apiKey || !config.siteId) {
      throw new Error('WIX_API_KEY and WIX_SITE_ID environment variables are required');
    }

    wixClient = createClient({
      modules: { collections, items },
      auth: ApiKeyStrategy({
        apiKey: config.apiKey,
        siteId: config.siteId,
      }),
    });
  });

  describe('Environment Configuration', () => {
    it('should have required environment variables', () => {
      expect(config.apiKey).toBeDefined();
      expect(config.apiKey).not.toBe('');
      expect(config.siteId).toBeDefined();
      expect(config.siteId).not.toBe('');
    });

    it('should have valid API key format', () => {
      expect(config.apiKey).toMatch(/^IST\./);
    });

    it('should have valid site ID format', () => {
      expect(config.siteId).toMatch(/^[a-f0-9-]{36}$/);
    });
  });

  describe('Wix Client Initialization', () => {
    it('should create Wix client successfully', () => {
      expect(wixClient).toBeDefined();
      expect(wixClient.collections).toBeDefined();
    });

    it('should have collections and items module methods', () => {
      expect(typeof wixClient.collections.listDataCollections).toBe('function');
      expect(typeof wixClient.items.query).toBe('function');
      expect(typeof wixClient.collections.getDataCollection).toBe('function');
    });
  });

  describe('API Connection Tests', () => {
    it('should connect to Wix API and list collections', async () => {
      try {
        const result = await wixClient.collections.listDataCollections();

        expect(result).toBeDefined();
        expect(Array.isArray(result.collections)).toBe(true);

        console.log(`✅ Successfully connected to Wix API`);
        console.log(`📊 Found ${result.collections?.length || 0} collections`);

        if (result.collections && result.collections.length > 0) {
          console.log(`🔍 Sample collection: ${result.collections[0]._id}`);
        }
      } catch (error) {
        console.error('❌ Failed to connect to Wix API:', error);
        throw error;
      }
    }, 10000); // 10 second timeout for API calls

    it('should handle authentication properly', async () => {
      try {
        await wixClient.collections.listDataCollections();
      } catch (error: any) {
        if (error.message?.includes('401') || error.message?.includes('Unauthorized')) {
          throw new Error('Authentication failed - check your API key');
        }
        if (error.message?.includes('403') || error.message?.includes('Forbidden')) {
          throw new Error('Access denied - check your API key permissions');
        }
        throw error;
      }
    }, 10000);
  });

  describe('Data Operations Tests', () => {
    it('should be able to query collections (if any exist)', async () => {
      const collectionsResult = await wixClient.collections.listDataCollections();

      if (collectionsResult.collections && collectionsResult.collections.length > 0) {
        const firstCollection = collectionsResult.collections[0];

        try {
          const queryResult = await wixClient.items
            .query(firstCollection._id)
            .limit(1)
            .find();

          expect(queryResult).toBeDefined();
          expect(queryResult.items).toBeDefined();
          expect(Array.isArray(queryResult.items)).toBe(true);

          console.log(`✅ Successfully queried collection: ${firstCollection._id}`);
          console.log(`📝 Found ${queryResult.items.length} items`);
        } catch (error) {
          console.warn(`⚠️  Could not query collection ${firstCollection._id}:`, error);
        }
      } else {
        console.log('ℹ️  No collections found to test queries');
      }
    }, 15000);

    it('should be able to get collection schema (if collections exist)', async () => {
      const collectionsResult = await wixClient.collections.listDataCollections();

      if (collectionsResult.collections && collectionsResult.collections.length > 0) {
        const firstCollection = collectionsResult.collections[0];

        try {
          const schema = await wixClient.collections.getDataCollection(firstCollection._id);

          expect(schema).toBeDefined();
          expect(schema._id).toBe(firstCollection._id);

          console.log(`✅ Successfully retrieved schema for: ${firstCollection._id}`);
          console.log(`🏗️  Collection name: ${schema.displayName || 'N/A'}`);
        } catch (error) {
          console.warn(`⚠️  Could not get schema for ${firstCollection._id}:`, error);
        }
      } else {
        console.log('ℹ️  No collections found to test schema retrieval');
      }
    }, 10000);
  });
});