#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { createClient, ApiKeyStrategy } from '@wix/sdk';
import { collections, items } from '@wix/data';
import dotenv from 'dotenv';

dotenv.config();

interface WixConfig {
  apiKey: string;
  siteId: string;
  accountId?: string;
}

class WixDataMCPServer {
  private server: Server;
  private wixClient: any;

  constructor() {
    this.server = new Server(
      {
        name: 'wix-data-mcp-server',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupToolHandlers();
    this.setupErrorHandling();
  }

  private async initializeWixClient(): Promise<void> {
    console.error('[DEBUG] Initializing Wix client...');

    const config: WixConfig = {
      apiKey: process.env.WIX_API_KEY!,
      siteId: process.env.WIX_SITE_ID!,
      accountId: process.env.WIX_ACCOUNT_ID,
    };

    console.error('[DEBUG] Config loaded:', {
      hasApiKey: !!config.apiKey,
      hasSiteId: !!config.siteId,
      hasAccountId: !!config.accountId,
      apiKeyLength: config.apiKey?.length || 0,
    });

    if (!config.apiKey || !config.siteId) {
      const error = 'WIX_API_KEY and WIX_SITE_ID are required environment variables';
      console.error('[ERROR]', error);
      throw new Error(error);
    }

    try {
      this.wixClient = createClient({
        modules: { collections, items },
        auth: ApiKeyStrategy({
          apiKey: config.apiKey,
          siteId: config.siteId,
        }),
      });
      console.error('[DEBUG] Wix client created successfully');
    } catch (error) {
      console.error('[ERROR] Failed to create Wix client:', error);
      throw error;
    }
  }

  private setupToolHandlers(): void {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'list_collections',
          description: 'List data collections in the Wix site with optional search and field filtering. Use search to find specific collections and fields to limit returned data for token efficiency.',
          inputSchema: {
            type: 'object',
            properties: {
              search: {
                type: 'string',
                description: 'Search collections by name or ID (case-insensitive partial match)',
              },
              fields: {
                type: 'array',
                description: 'Specify which fields to return: "basic" (id, name, dates), "schema" (include field definitions), or "all" (everything). Defaults to "basic" for token efficiency.',
                items: {
                  type: 'string',
                  enum: ['basic', 'schema', 'all']
                },
                default: ['basic']
              },
              limit: {
                type: 'number',
                description: 'Maximum number of collections to return (1-50, default: 10)',
                default: 10,
                minimum: 1,
                maximum: 50
              }
            },
          },
        },
        {
          name: 'get_collection_schema',
          description: 'Get the schema for a specific collection',
          inputSchema: {
            type: 'object',
            properties: {
              collectionId: {
                type: 'string',
                description: 'The ID of the collection to get schema for',
              },
            },
            required: ['collectionId'],
          },
        },
        {
          name: 'query_items',
          description: 'Query items from a collection with optional filters, sorting, and pagination',
          inputSchema: {
            type: 'object',
            properties: {
              collectionId: {
                type: 'string',
                description: 'The ID of the collection to query',
              },
              filter: {
                type: 'object',
                description: 'Filter criteria for the query',
              },
              sort: {
                type: 'array',
                description: 'Sort criteria for the query',
                items: {
                  type: 'object',
                  properties: {
                    fieldName: { type: 'string' },
                    order: { type: 'string', enum: ['asc', 'desc'] },
                  },
                },
              },
              skip: {
                type: 'number',
                description: 'Number of items to skip for pagination',
                default: 0,
              },
              limit: {
                type: 'number',
                description: 'Maximum number of items to return',
                default: 50,
              },
            },
            required: ['collectionId'],
          },
        },
        {
          name: 'get_item',
          description: 'Get a single item by ID from a collection',
          inputSchema: {
            type: 'object',
            properties: {
              collectionId: {
                type: 'string',
                description: 'The ID of the collection',
              },
              itemId: {
                type: 'string',
                description: 'The ID of the item to retrieve',
              },
            },
            required: ['collectionId', 'itemId'],
          },
        },
        {
          name: 'insert_item',
          description: 'Insert a new item into a collection',
          inputSchema: {
            type: 'object',
            properties: {
              collectionId: {
                type: 'string',
                description: 'The ID of the collection to insert into',
              },
              item: {
                type: 'object',
                description: 'The item data to insert',
              },
              confirm: {
                type: 'boolean',
                description: 'Confirm the insert operation (required for safety)',
                default: false,
              },
            },
            required: ['collectionId', 'item', 'confirm'],
          },
        },
        {
          name: 'update_item',
          description: 'Update an existing item in a collection',
          inputSchema: {
            type: 'object',
            properties: {
              collectionId: {
                type: 'string',
                description: 'The ID of the collection',
              },
              itemId: {
                type: 'string',
                description: 'The ID of the item to update',
              },
              item: {
                type: 'object',
                description: 'The updated item data',
              },
              confirm: {
                type: 'boolean',
                description: 'Confirm the update operation (required for safety)',
                default: false,
              },
            },
            required: ['collectionId', 'itemId', 'item', 'confirm'],
          },
        },
        {
          name: 'delete_item',
          description: 'Delete an item from a collection',
          inputSchema: {
            type: 'object',
            properties: {
              collectionId: {
                type: 'string',
                description: 'The ID of the collection',
              },
              itemId: {
                type: 'string',
                description: 'The ID of the item to delete',
              },
              confirm: {
                type: 'boolean',
                description: 'Confirm the delete operation (required for safety - this action cannot be undone)',
                default: false,
              },
            },
            required: ['collectionId', 'itemId', 'confirm'],
          },
        },
        {
          name: 'bulk_insert',
          description: 'Insert multiple items into a collection',
          inputSchema: {
            type: 'object',
            properties: {
              collectionId: {
                type: 'string',
                description: 'The ID of the collection to insert into',
              },
              items: {
                type: 'array',
                description: 'Array of items to insert',
                items: { type: 'object' },
              },
              confirm: {
                type: 'boolean',
                description: 'Confirm the bulk insert operation (required for safety)',
                default: false,
              },
            },
            required: ['collectionId', 'items', 'confirm'],
          },
        },
        {
          name: 'aggregate_data',
          description: 'Perform aggregations on collection data',
          inputSchema: {
            type: 'object',
            properties: {
              collectionId: {
                type: 'string',
                description: 'The ID of the collection to aggregate',
              },
              operation: {
                type: 'string',
                enum: ['count', 'sum', 'avg', 'min', 'max'],
                description: 'The aggregation operation to perform',
              },
              field: {
                type: 'string',
                description: 'The field to aggregate (required for sum, avg, min, max)',
              },
              filter: {
                type: 'object',
                description: 'Filter criteria for the aggregation',
              },
            },
            required: ['collectionId', 'operation'],
          },
        },
      ],
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      console.error(`[DEBUG] Tool called: ${name}`, args ? { args } : '');

      try {
        await this.initializeWixClient();

        switch (name) {
          case 'list_collections':
            return await this.listCollections(args);

          case 'get_collection_schema':
            return await this.getCollectionSchema(args?.collectionId as string);

          case 'query_items':
            return await this.queryItems(args);

          case 'get_item':
            return await this.getItem(args?.collectionId as string, args?.itemId as string);

          case 'insert_item':
            return await this.insertItem(args?.collectionId as string, args?.item, args?.confirm as boolean);

          case 'update_item':
            return await this.updateItem(args?.collectionId as string, args?.itemId as string, args?.item, args?.confirm as boolean);

          case 'delete_item':
            return await this.deleteItem(args?.collectionId as string, args?.itemId as string, args?.confirm as boolean);

          case 'bulk_insert':
            return await this.bulkInsert(args?.collectionId as string, args?.items as any[], args?.confirm as boolean);

          case 'aggregate_data':
            return await this.aggregateData(args);

          default:
            throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
        }
      } catch (error) {
        console.error(`[ERROR] Tool ${name} failed:`, error);
        if (error instanceof Error) {
          console.error('[ERROR] Stack trace:', error.stack);
        }
        throw new McpError(
          ErrorCode.InternalError,
          `Error executing ${name}: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    });
  }

  private async listCollections(args: any = {}) {
    console.error('[DEBUG] Calling listDataCollections...');
    const { search, fields = ['basic'], limit = 10 } = args;

    try {
      const collectionsResult = await this.wixClient.collections.listDataCollections();
      console.error('[DEBUG] Collections result received, processing...');

      let filteredCollections = collectionsResult.collections || [];

      // Apply search filter if provided
      if (search && search.trim()) {
        const searchTerm = search.toLowerCase().trim();
        filteredCollections = filteredCollections.filter((collection: any) =>
          collection._id?.toLowerCase().includes(searchTerm) ||
          collection.displayName?.toLowerCase().includes(searchTerm)
        );
      }

      // Apply limit
      filteredCollections = filteredCollections.slice(0, Math.min(limit, 50));

      // Determine what fields to include based on the fields parameter
      const includeBasic = fields.includes('basic') || fields.includes('all');
      const includeSchema = fields.includes('schema') || fields.includes('all');

      const processedCollections = filteredCollections.map((collection: any) => {
        const result: any = {};

        if (includeBasic) {
          result._id = collection._id;
          result.displayName = collection.displayName;
          result._createdDate = collection._createdDate;
          result._updatedDate = collection._updatedDate;
        }

        if (includeSchema && collection.fields) {
          result.fields = collection.fields.map((field: any) => ({
            key: field.key,
            displayName: field.displayName,
            type: field.type
          }));
          result.fieldCount = collection.fields.length;
        }

        return result;
      });

      const result = {
        collections: processedCollections,
        metadata: {
          total: processedCollections.length,
          searchApplied: !!search,
          searchTerm: search || null,
          fieldsReturned: fields,
          limit: limit
        },
        pagingMetadata: {
          count: processedCollections.length,
          offset: 0,
          total: collectionsResult.pagingMetadata?.total || processedCollections.length,
          tooManyToCount: collectionsResult.pagingMetadata?.tooManyToCount || false
        }
      };

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (error) {
      console.error('[ERROR] Failed to list collections:', error);
      throw error;
    }
  }

  private async getCollectionSchema(collectionId: string) {
    const collection = await this.wixClient.collections.getDataCollection(collectionId);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(collection, null, 2),
        },
      ],
    };
  }

  private async queryItems(args: any) {
    const { collectionId, filter, sort, skip = 0, limit = 50 } = args;

    let query = this.wixClient.items.query(collectionId);

    if (filter) {
      query = query.where(filter);
    }

    if (sort && sort.length > 0) {
      for (const sortItem of sort) {
        query = sortItem.order === 'desc'
          ? query.descending(sortItem.fieldName)
          : query.ascending(sortItem.fieldName);
      }
    }

    if (skip > 0) {
      query = query.skip(skip);
    }

    query = query.limit(limit);

    const result = await query.find();
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  }

  private async getItem(collectionId: string, itemId: string) {
    const item = await this.wixClient.items.getDataItem(collectionId, itemId);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(item, null, 2),
        },
      ],
    };
  }

  private async insertItem(collectionId: string, item: any, confirm: boolean = false) {
    if (!confirm) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'insert',
              status: 'confirmation_required',
              message: 'Insert operation requires confirmation. Please set confirm=true to proceed.',
              collectionId,
              itemToInsert: item,
              warning: 'This will add a new item to the collection.'
            }, null, 2),
          },
        ],
      };
    }

    const result = await this.wixClient.items.insertDataItem(collectionId, {
      dataItem: item,
    });

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            operation: 'insert',
            status: 'completed',
            success: !!result.dataItem?._id,
            result,
            message: result.dataItem?._id ? `Successfully inserted item with ID: ${result.dataItem._id}` : 'Insert operation completed but no ID returned'
          }, null, 2),
        },
      ],
    };
  }

  private async updateItem(collectionId: string, itemId: string, item: any, confirm: boolean = false) {
    if (!confirm) {
      // Try to get current item to show what will be changed
      let currentItem = null;
      try {
        const current = await this.wixClient.items.getDataItem(collectionId, itemId);
        currentItem = current.dataItem;
      } catch (error) {
        // Item might not exist
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'update',
              status: 'confirmation_required',
              message: 'Update operation requires confirmation. Please set confirm=true to proceed.',
              collectionId,
              itemId,
              currentItem,
              updatedItem: { ...item, _id: itemId },
              warning: 'This will permanently modify the existing item.'
            }, null, 2),
          },
        ],
      };
    }

    const result = await this.wixClient.items.updateDataItem(collectionId, itemId, {
      dataItem: { ...item, _id: itemId },
    });

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            operation: 'update',
            status: 'completed',
            success: !!result.dataItem,
            result,
            message: `Successfully updated item ${itemId} in collection ${collectionId}`
          }, null, 2),
        },
      ],
    };
  }

  private async deleteItem(collectionId: string, itemId: string, confirm: boolean = false) {
    if (!confirm) {
      // Try to get current item to show what will be deleted
      let currentItem = null;
      try {
        const current = await this.wixClient.items.getDataItem(collectionId, itemId);
        currentItem = current.dataItem;
      } catch (error) {
        // Item might not exist
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'delete',
              status: 'confirmation_required',
              message: 'Delete operation requires confirmation. Please set confirm=true to proceed.',
              collectionId,
              itemId,
              itemToDelete: currentItem,
              warning: '⚠️  This action cannot be undone! The item will be permanently deleted.'
            }, null, 2),
          },
        ],
      };
    }

    await this.wixClient.items.removeDataItem(collectionId, itemId);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            operation: 'delete',
            status: 'completed',
            success: true,
            message: `Successfully deleted item ${itemId} from collection ${collectionId}`,
            collectionId,
            itemId
          }, null, 2),
        },
      ],
    };
  }

  private async bulkInsert(collectionId: string, items: any[], confirm: boolean = false) {
    if (!confirm) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'bulk_insert',
              status: 'confirmation_required',
              message: 'Bulk insert operation requires confirmation. Please set confirm=true to proceed.',
              collectionId,
              itemCount: items.length,
              itemsToInsert: items,
              warning: `This will add ${items.length} new items to the collection.`
            }, null, 2),
          },
        ],
      };
    }

    const result = await this.wixClient.items.bulkInsertDataItems(collectionId, {
      dataItems: items,
    });

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            operation: 'bulk_insert',
            status: 'completed',
            success: !!result.dataItems,
            result,
            message: `Successfully inserted ${result.dataItems?.length || 0} items into collection ${collectionId}`
          }, null, 2),
        },
      ],
    };
  }

  private async aggregateData(args: any) {
    const { collectionId, operation, field, filter } = args;

    let query = this.wixClient.items.aggregateDataItems(collectionId);

    if (filter) {
      query = query.where(filter);
    }

    let result;
    switch (operation) {
      case 'count':
        result = await query.count();
        break;
      case 'sum':
        if (!field) throw new Error('Field is required for sum operation');
        result = await query.sum(field);
        break;
      case 'avg':
        if (!field) throw new Error('Field is required for avg operation');
        result = await query.avg(field);
        break;
      case 'min':
        if (!field) throw new Error('Field is required for min operation');
        result = await query.min(field);
        break;
      case 'max':
        if (!field) throw new Error('Field is required for max operation');
        result = await query.max(field);
        break;
      default:
        throw new Error(`Unknown aggregation operation: ${operation}`);
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  }

  private setupErrorHandling(): void {
    this.server.onerror = (error) => {
      console.error('[MCP Error]', error);
    };

    process.on('SIGINT', async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  async run(): Promise<void> {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Wix Data MCP server running on stdio');
  }
}

const server = new WixDataMCPServer();
server.run().catch(console.error);