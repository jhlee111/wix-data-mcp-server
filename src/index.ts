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
import fs from 'fs/promises';
import path from 'path';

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
          name: 'create_collection',
          description: 'Create a new data collection. ⚠️ CAUTION: This creates a permanent collection in the database. Requires explicit confirmation.',
          inputSchema: {
            type: 'object',
            properties: {
              id: {
                type: 'string',
                description: 'The unique ID for the collection (alphanumeric and underscores only, cannot start with number)',
              },
              displayName: {
                type: 'string',
                description: 'The display name for the collection',
              },
              fields: {
                type: 'array',
                description: 'Array of field definitions for the collection',
                items: {
                  type: 'object',
                  properties: {
                    key: {
                      type: 'string',
                      description: 'The field key/identifier (alphanumeric and underscores)',
                    },
                    displayName: {
                      type: 'string',
                      description: 'The display name for the field',
                    },
                    type: {
                      type: 'string',
                      enum: ['TEXT', 'NUMBER', 'BOOLEAN', 'DATETIME', 'IMAGE', 'DOCUMENT', 'URL', 'RICH_TEXT', 'REFERENCE', 'MULTI_REFERENCE', 'ARRAY_STRING', 'ARRAY_DOCUMENT', 'OBJECT', 'RICH_CONTENT', 'MEDIA_GALLERY', 'ADDRESS', 'PAGE_LINK', 'TIME', 'LANGUAGE', 'COLOR'],
                      description: 'The field data type',
                    },
                    description: {
                      type: 'string',
                      description: 'Optional description for the field',
                    },
                  },
                  required: ['key', 'type'],
                },
              },
              permissions: {
                type: 'object',
                description: 'Collection permissions (optional, defaults to ADMIN for all)',
                properties: {
                  insert: {
                    type: 'string',
                    enum: ['ANYONE', 'SITE_MEMBER', 'SITE_MEMBER_AUTHOR', 'ADMIN'],
                    default: 'ADMIN',
                  },
                  update: {
                    type: 'string',
                    enum: ['ANYONE', 'SITE_MEMBER', 'SITE_MEMBER_AUTHOR', 'ADMIN'],
                    default: 'ADMIN',
                  },
                  remove: {
                    type: 'string',
                    enum: ['ANYONE', 'SITE_MEMBER', 'SITE_MEMBER_AUTHOR', 'ADMIN'],
                    default: 'ADMIN',
                  },
                  read: {
                    type: 'string',
                    enum: ['ANYONE', 'SITE_MEMBER', 'SITE_MEMBER_AUTHOR', 'ADMIN'],
                    default: 'ADMIN',
                  },
                },
              },
              confirm: {
                type: 'boolean',
                description: '⚠️ REQUIRED: Set to true to confirm collection creation',
                default: false,
              },
            },
            required: ['id', 'confirm'],
          },
        },
        {
          name: 'delete_collection',
          description: 'Delete a data collection. ⚠️ EXTREME CAUTION: This PERMANENTLY deletes the entire collection and ALL its data. This action cannot be undone!',
          inputSchema: {
            type: 'object',
            properties: {
              collectionId: {
                type: 'string',
                description: 'The ID of the collection to delete',
              },
              confirmDeletion: {
                type: 'boolean',
                description: '⚠️ REQUIRED: Set to true to confirm permanent deletion',
                default: false,
              },
              doubleConfirm: {
                type: 'string',
                description: '⚠️ REQUIRED: Type "DELETE COLLECTION" exactly to double-confirm',
              },
            },
            required: ['collectionId', 'confirmDeletion', 'doubleConfirm'],
          },
        },
        {
          name: 'update_collection',
          description: 'Update a data collection\'s properties. ⚠️ CAUTION: Changes collection structure. Requires confirmation.',
          inputSchema: {
            type: 'object',
            properties: {
              id: {
                type: 'string',
                description: 'The ID of the collection to update',
              },
              displayName: {
                type: 'string',
                description: 'New display name for the collection (optional)',
              },
              permissions: {
                type: 'object',
                description: 'Updated permissions (optional)',
                properties: {
                  insert: {
                    type: 'string',
                    enum: ['ANYONE', 'SITE_MEMBER', 'SITE_MEMBER_AUTHOR', 'ADMIN'],
                  },
                  update: {
                    type: 'string',
                    enum: ['ANYONE', 'SITE_MEMBER', 'SITE_MEMBER_AUTHOR', 'ADMIN'],
                  },
                  remove: {
                    type: 'string',
                    enum: ['ANYONE', 'SITE_MEMBER', 'SITE_MEMBER_AUTHOR', 'ADMIN'],
                  },
                  read: {
                    type: 'string',
                    enum: ['ANYONE', 'SITE_MEMBER', 'SITE_MEMBER_AUTHOR', 'ADMIN'],
                  },
                },
              },
              confirm: {
                type: 'boolean',
                description: '⚠️ REQUIRED: Set to true to confirm collection update',
                default: false,
              },
            },
            required: ['id', 'confirm'],
          },
        },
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
        {
          name: 'get_page_list',
          description: 'List all Wix frontend pages with their metadata from src/pages directory',
          inputSchema: {
            type: 'object',
            properties: {
              projectPath: {
                type: 'string',
                description: 'Path to the Wix project root directory (contains src/pages)',
              },
            },
            required: ['projectPath'],
          },
        },
        {
          name: 'get_page_elements',
          description: 'Get all UI elements and their types for a specific Wix page',
          inputSchema: {
            type: 'object',
            properties: {
              projectPath: {
                type: 'string',
                description: 'Path to the Wix project root directory',
              },
              pageId: {
                type: 'string',
                description: 'The 5-letter page ID (e.g., "agclu", "b63a4")',
              },
            },
            required: ['projectPath', 'pageId'],
          },
        },
        {
          name: 'get_element_type_info',
          description: 'Get detailed properties and methods for a specific $w element type',
          inputSchema: {
            type: 'object',
            properties: {
              projectPath: {
                type: 'string',
                description: 'Path to the Wix project root directory',
              },
              elementType: {
                type: 'string',
                description: 'The element type to get info for (e.g., "Button", "Text", "Image")',
              },
              includeInherited: {
                type: 'boolean',
                description: 'Include properties/methods from parent interfaces and mixins (default: true)',
                default: true,
              },
            },
            required: ['projectPath', 'elementType'],
          },
        },
        {
          name: 'list_available_element_types',
          description: 'List all available $w element types with basic information',
          inputSchema: {
            type: 'object',
            properties: {
              projectPath: {
                type: 'string',
                description: 'Path to the Wix project root directory',
              },
              category: {
                type: 'string',
                description: 'Filter by category: "all", "form", "display", "container", "media" (default: "all")',
                enum: ['all', 'form', 'display', 'container', 'media'],
                default: 'all',
              },
            },
            required: ['projectPath'],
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
          case 'create_collection':
            return await this.createCollection(args);

          case 'delete_collection':
            return await this.deleteCollection(args);

          case 'update_collection':
            return await this.updateCollection(args);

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

          case 'get_page_list':
            return await this.getPageList(args?.projectPath as string);

          case 'get_page_elements':
            return await this.getPageElements(args?.projectPath as string, args?.pageId as string);

          case 'get_element_type_info':
            return await this.getElementTypeInfo(args?.projectPath as string, args?.elementType as string, args?.includeInherited as boolean);

          case 'list_available_element_types':
            return await this.listAvailableElementTypes(args?.projectPath as string, args?.category as string);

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

  private async createCollection(args: any) {
    const { id, displayName, fields = [], permissions, confirm } = args;

    if (!confirm) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'create_collection',
              status: 'confirmation_required',
              message: '⚠️ Collection creation requires confirmation. Please set confirm=true to proceed.',
              warning: 'This will create a permanent collection in your Wix database.',
              collectionDetails: {
                id,
                displayName: displayName || id,
                fields: fields.length > 0 ? fields : 'No custom fields (only system fields)',
                permissions: permissions || {
                  insert: 'ADMIN',
                  update: 'ADMIN',
                  remove: 'ADMIN',
                  read: 'ADMIN'
                }
              }
            }, null, 2),
          },
        ],
      };
    }

    try {
      console.error('[DEBUG] Creating collection:', { id, displayName, fields });

      const collectionToCreate: any = {
        _id: id,
        displayName: displayName || id,
        fields: fields || [],
        permissions: permissions || {
          insert: 'ADMIN',
          update: 'ADMIN',
          remove: 'ADMIN',
          read: 'ADMIN'
        }
      };

      const result = await this.wixClient.collections.createDataCollection(collectionToCreate);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'create_collection',
              status: 'completed',
              success: true,
              message: `Successfully created collection '${id}'`,
              collection: result.collection
            }, null, 2),
          },
        ],
      };
    } catch (error) {
      console.error('[ERROR] Failed to create collection:', error);
      throw error;
    }
  }

  private async deleteCollection(args: any) {
    const { collectionId, confirmDeletion, doubleConfirm } = args;

    if (!confirmDeletion || doubleConfirm !== 'DELETE COLLECTION') {
      // Try to get collection info to show what will be deleted
      let collectionInfo = null;
      let itemCount = 0;
      try {
        const collection = await this.wixClient.collections.getDataCollection(collectionId);
        collectionInfo = collection.collection;

        // Try to get item count
        const items = await this.wixClient.items.aggregateDataItems(collectionId).count();
        itemCount = items;
      } catch (error) {
        // Collection might not exist or error getting info
        console.error('[DEBUG] Could not get collection info:', error);
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'delete_collection',
              status: 'confirmation_required',
              message: '⚠️⚠️⚠️ EXTREME CAUTION: Collection deletion requires double confirmation.',
              warning: 'THIS ACTION CANNOT BE UNDONE! All data in the collection will be permanently lost!',
              requirements: [
                'Set confirmDeletion=true',
                'Set doubleConfirm="DELETE COLLECTION" (exactly as shown)'
              ],
              collectionToDelete: {
                id: collectionId,
                displayName: collectionInfo?.displayName || 'Unknown',
                itemCount: itemCount || 'Unknown',
                fields: collectionInfo?.fields?.length || 'Unknown'
              }
            }, null, 2),
          },
        ],
      };
    }

    try {
      console.error('[DEBUG] Deleting collection:', collectionId);

      await this.wixClient.collections.deleteDataCollection(collectionId);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'delete_collection',
              status: 'completed',
              success: true,
              message: `Successfully deleted collection '${collectionId}' and all its data`,
              warning: 'This action was permanent and cannot be undone'
            }, null, 2),
          },
        ],
      };
    } catch (error) {
      console.error('[ERROR] Failed to delete collection:', error);
      throw error;
    }
  }

  private async updateCollection(args: any) {
    const { id, displayName, permissions, confirm } = args;

    if (!confirm) {
      // Try to get current collection info
      let currentCollection = null;
      try {
        const collection = await this.wixClient.collections.getDataCollection(id);
        currentCollection = collection.collection;
      } catch (error) {
        console.error('[DEBUG] Could not get current collection info:', error);
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'update_collection',
              status: 'confirmation_required',
              message: '⚠️ Collection update requires confirmation. Please set confirm=true to proceed.',
              warning: 'This will modify the collection structure and permissions.',
              currentCollection: currentCollection ? {
                id: currentCollection._id,
                displayName: currentCollection.displayName,
                permissions: currentCollection.permissions
              } : 'Could not retrieve current collection info',
              proposedChanges: {
                displayName: displayName || 'No change',
                permissions: permissions || 'No change'
              }
            }, null, 2),
          },
        ],
      };
    }

    try {
      console.error('[DEBUG] Updating collection:', { id, displayName, permissions });

      // First get the current collection to preserve existing fields
      const currentCollection = await this.wixClient.collections.getDataCollection(id);

      const collectionToUpdate: any = {
        _id: id,
        displayName: displayName || currentCollection.collection.displayName,
        fields: currentCollection.collection.fields, // Preserve existing fields
        permissions: permissions || currentCollection.collection.permissions,
        revision: currentCollection.collection.revision
      };

      const result = await this.wixClient.collections.updateDataCollection(collectionToUpdate);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              operation: 'update_collection',
              status: 'completed',
              success: true,
              message: `Successfully updated collection '${id}'`,
              collection: result.collection
            }, null, 2),
          },
        ],
      };
    } catch (error) {
      console.error('[ERROR] Failed to update collection:', error);
      throw error;
    }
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

  private async getPageList(projectPath: string) {
    try {
      console.error('[DEBUG] Getting page list from:', projectPath);

      // Check if this is a Wix project by looking for wix.config.json
      const wixConfigPath = path.join(projectPath, 'wix.config.json');
      try {
        await fs.access(wixConfigPath);
      } catch (error) {
        throw new Error(`This is not a Wix project directory. wix.config.json not found at ${wixConfigPath}. Page introspection tools only work within Wix project directories.`);
      }

      const pagesPath = path.join(projectPath, 'src', 'pages');

      // Check if pages directory exists
      try {
        await fs.access(pagesPath);
      } catch (error) {
        throw new Error(`Pages directory not found at ${pagesPath}. Make sure projectPath points to the Wix project root.`);
      }

      // Read all files in pages directory
      const files = await fs.readdir(pagesPath);

      // Filter for .js files with the Wix page pattern (name.xxxxx.js)
      const pageFiles = files.filter(file => {
        const match = file.match(/^(.+?)\.([a-z0-9]{5})\.js$/);
        return match !== null;
      });

      // Extract page information
      const pages = pageFiles.map(file => {
        const match = file.match(/^(.+?)\.([a-z0-9]{5})\.js$/)!;
        return {
          name: match[1],
          pageId: match[2],
          fileName: file,
          jsPath: path.join(pagesPath, file),
          typeDefPath: path.join(projectPath, '.wix', 'types', match[2], `${match[2]}.d.ts`)
        };
      });

      // Check for master page
      const masterPagePath = path.join(projectPath, '.wix', 'types', 'masterPage', 'masterPage.d.ts');
      let hasMasterPage = false;
      try {
        await fs.access(masterPagePath);
        hasMasterPage = true;
      } catch {
        // Master page doesn't exist
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              projectPath,
              pagesDirectory: pagesPath,
              pages,
              pageCount: pages.length,
              hasMasterPage,
              masterPageTypeDefPath: hasMasterPage ? masterPagePath : null
            }, null, 2),
          },
        ],
      };
    } catch (error) {
      console.error('[ERROR] Failed to get page list:', error);
      throw error;
    }
  }

  private async getPageElements(projectPath: string, pageId: string) {
    try {
      console.error('[DEBUG] Getting page elements for:', pageId);

      // Check if this is a Wix project by looking for wix.config.json
      const wixConfigPath = path.join(projectPath, 'wix.config.json');
      try {
        await fs.access(wixConfigPath);
      } catch (error) {
        throw new Error(`This is not a Wix project directory. wix.config.json not found at ${wixConfigPath}. Page introspection tools only work within Wix project directories.`);
      }

      // Read the type definition file for the page
      const typeDefPath = path.join(projectPath, '.wix', 'types', pageId, `${pageId}.d.ts`);

      let typeContent: string;
      try {
        typeContent = await fs.readFile(typeDefPath, 'utf-8');
      } catch (error) {
        throw new Error(`Type definition file not found at ${typeDefPath}. Make sure the pageId is correct.`);
      }

      // Parse the type definition to extract elements
      const elements: any[] = [];

      // Extract PageElementsMap
      const pageElementsMatch = typeContent.match(/type\s+PageElementsMap\s*=\s*(?:MasterPageElementsMap\s*&\s*)?{([^}]*)}/s);
      if (pageElementsMatch) {
        const elementsContent = pageElementsMatch[1];
        const elementMatches = elementsContent.matchAll(/"([^"]+)":\s*([^;]+);/g);

        for (const match of elementMatches) {
          const [, elementId, elementType] = match;
          elements.push({
            id: elementId,
            type: elementType.trim()
          });
        }
      }

      // Check if it references MasterPageElementsMap
      const referencesMasterPage = typeContent.includes('MasterPageElementsMap');

      // If it references master page, also get master page elements
      let masterPageElements: any[] = [];
      if (referencesMasterPage) {
        const masterPagePath = path.join(projectPath, '.wix', 'types', 'masterPage', 'masterPage.d.ts');
        try {
          const masterContent = await fs.readFile(masterPagePath, 'utf-8');
          const masterElementsMatch = masterContent.match(/type\s+MasterPageElementsMap\s*=\s*{([^}]*)}/s);
          if (masterElementsMatch) {
            const elementsContent = masterElementsMatch[1];
            const elementMatches = elementsContent.matchAll(/"([^"]+)":\s*([^;]+);/g);

            for (const match of elementMatches) {
              const [, elementId, elementType] = match;
              masterPageElements.push({
                id: elementId,
                type: elementType.trim(),
                fromMasterPage: true
              });
            }
          }
        } catch (error) {
          console.error('[DEBUG] Could not read master page:', error);
        }
      }

      // Combine all elements
      const allElements = [...masterPageElements, ...elements];

      // Group elements by type for summary
      const elementsByType: Record<string, string[]> = {};
      for (const element of allElements) {
        const type = element.type;
        if (!elementsByType[type]) {
          elementsByType[type] = [];
        }
        elementsByType[type].push(element.id);
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              pageId,
              typeDefPath,
              referencesMasterPage,
              elements: allElements,
              elementCount: allElements.length,
              pageSpecificCount: elements.length,
              masterPageCount: masterPageElements.length,
              elementsByType
            }, null, 2),
          },
        ],
      };
    } catch (error) {
      console.error('[ERROR] Failed to get page elements:', error);
      throw error;
    }
  }

  private async getElementTypeInfo(projectPath: string, elementType: string, includeInherited: boolean = true) {
    try {
      console.error('[DEBUG] Getting type info for element:', elementType);

      // Check if this is a Wix project by looking for wix.config.json
      const wixConfigPath = path.join(projectPath, 'wix.config.json');
      try {
        await fs.access(wixConfigPath);
      } catch (error) {
        throw new Error(`This is not a Wix project directory. wix.config.json not found at ${wixConfigPath}. Page introspection tools only work within Wix project directories.`);
      }

      const wTypePath = path.join(projectPath, '.wix', 'types', 'wix-code-types', 'dist', 'types', 'common', '$w.d.ts');

      let typeContent: string;
      try {
        typeContent = await fs.readFile(wTypePath, 'utf-8');
      } catch (error) {
        throw new Error(`$w type definitions not found at ${wTypePath}. Make sure the project has Wix types installed.`);
      }

      // Clean element type (remove $w. prefix if present)
      const cleanType = elementType.replace('$w.', '');

      // Find the interface definition for this element
      const interfaceRegex = new RegExp(`interface\\s+${cleanType}\\s+(?:extends\\s+([^{]+))?\\s*{([^}]*(?:{[^}]*}[^}]*)*)\\}`, 's');
      const interfaceMatch = typeContent.match(interfaceRegex);

      if (!interfaceMatch) {
        throw new Error(`Element type '${cleanType}' not found in $w type definitions.`);
      }

      const [, extendsClause, interfaceBody] = interfaceMatch;

      // Parse parent interfaces and mixins
      let parentTypes: string[] = [];
      if (extendsClause && includeInherited) {
        parentTypes = extendsClause.split(',').map(t => t.trim());
      }

      // Extract properties and methods from the interface body
      const members: any[] = [];

      // Match properties and methods
      const memberRegex = /^\s*(?:readonly\s+)?(\w+)(?:\?)?:\s*([^;]+);/gm;
      let match;
      while ((match = memberRegex.exec(interfaceBody)) !== null) {
        const [, memberName, memberType] = match;
        const isFunction = memberType.includes('=>') || memberType.includes('(');
        members.push({
          name: memberName,
          type: isFunction ? 'method' : 'property',
          signature: memberType.trim(),
          inherited: false
        });
      }

      // If includeInherited, also get members from parent types
      let inheritedMembers: any[] = [];
      if (includeInherited && parentTypes.length > 0) {
        for (const parentType of parentTypes) {
          const cleanParent = parentType.replace('$w.', '');
          const parentRegex = new RegExp(`interface\\s+${cleanParent}\\s*(?:extends\\s+[^{]+)?\\s*{([^}]*(?:{[^}]*}[^}]*)*)\\}`, 's');
          const parentMatch = typeContent.match(parentRegex);

          if (parentMatch) {
            const parentBody = parentMatch[1];
            let parentMemberMatch;
            while ((parentMemberMatch = memberRegex.exec(parentBody)) !== null) {
              const [, memberName, memberType] = parentMemberMatch;
              const isFunction = memberType.includes('=>') || memberType.includes('(');
              inheritedMembers.push({
                name: memberName,
                type: isFunction ? 'method' : 'property',
                signature: memberType.trim(),
                inherited: true,
                from: cleanParent
              });
            }
          }
        }
      }

      // Combine and deduplicate members
      const allMembers = [...members, ...inheritedMembers];
      const uniqueMembers = allMembers.reduce((acc: any[], member: any) => {
        if (!acc.find((m: any) => m.name === member.name)) {
          acc.push(member);
        }
        return acc;
      }, []);

      // Categorize members
      const properties = uniqueMembers.filter((m: any) => m.type === 'property');
      const methods = uniqueMembers.filter((m: any) => m.type === 'method');

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              elementType: cleanType,
              extends: parentTypes,
              properties: properties,
              methods: methods,
              propertyCount: properties.length,
              methodCount: methods.length,
              totalMembers: uniqueMembers.length,
              inheritedCount: uniqueMembers.filter((m: any) => m.inherited).length
            }, null, 2),
          },
        ],
      };
    } catch (error) {
      console.error('[ERROR] Failed to get element type info:', error);
      throw error;
    }
  }

  private async listAvailableElementTypes(projectPath: string, category: string = 'all') {
    try {
      console.error('[DEBUG] Listing available element types, category:', category);

      // Check if this is a Wix project by looking for wix.config.json
      const wixConfigPath = path.join(projectPath, 'wix.config.json');
      try {
        await fs.access(wixConfigPath);
      } catch (error) {
        throw new Error(`This is not a Wix project directory. wix.config.json not found at ${wixConfigPath}. Page introspection tools only work within Wix project directories.`);
      }

      const wTypePath = path.join(projectPath, '.wix', 'types', 'wix-code-types', 'dist', 'types', 'common', '$w.d.ts');

      let typeContent: string;
      try {
        typeContent = await fs.readFile(wTypePath, 'utf-8');
      } catch (error) {
        throw new Error(`$w type definitions not found at ${wTypePath}. Make sure the project has Wix types installed.`);
      }

      // Find all interface definitions in the $w namespace
      const interfaceRegex = /interface\s+(\w+)\s+(?:extends\s+([^{]+))?\s*{/g;
      const elementTypes: any[] = [];

      let match;
      while ((match = interfaceRegex.exec(typeContent)) !== null) {
        const [, typeName, extendsClause] = match;

        // Skip non-element types (mixins, handlers, etc.)
        if (typeName.endsWith('Mixin') || typeName.endsWith('Handler') || typeName.endsWith('Event') ||
            typeName.endsWith('Options') || typeName.endsWith('Validator') || typeName.endsWith('Callback')) {
          continue;
        }

        // Determine category based on extends clause or type name
        let elementCategory = 'other';
        if (extendsClause) {
          if (extendsClause.includes('FormElement')) {
            elementCategory = 'form';
          } else if (extendsClause.includes('Container') || typeName.includes('Container') ||
                     typeName === 'Box' || typeName === 'Column' || typeName === 'Section') {
            elementCategory = 'container';
          } else if (typeName === 'Image' || typeName === 'Video' || typeName === 'AudioPlayer' ||
                     typeName === 'Gallery') {
            elementCategory = 'media';
          } else if (typeName === 'Text' || typeName === 'RichTextBox' || typeName === 'CollapsibleText') {
            elementCategory = 'display';
          }
        }

        // Additional categorization based on type name
        if (elementCategory === 'other') {
          if (typeName === 'Button' || typeName === 'TextInput' || typeName === 'Dropdown' ||
              typeName === 'Checkbox' || typeName === 'RadioButtonGroup' || typeName === 'Switch' ||
              typeName === 'Slider' || typeName === 'DatePicker' || typeName === 'TimePicker') {
            elementCategory = 'form';
          } else if (typeName === 'Text' || typeName === 'Table' || typeName === 'Repeater') {
            elementCategory = 'display';
          }
        }

        // Apply category filter
        if (category === 'all' || category === elementCategory) {
          elementTypes.push({
            name: typeName,
            category: elementCategory,
            extends: extendsClause ? extendsClause.split(',').map(t => t.trim()) : []
          });
        }
      }

      // Sort alphabetically
      elementTypes.sort((a, b) => a.name.localeCompare(b.name));

      // Group by category
      const byCategory: Record<string, any[]> = {};
      for (const element of elementTypes) {
        if (!byCategory[element.category]) {
          byCategory[element.category] = [];
        }
        byCategory[element.category].push(element);
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              totalTypes: elementTypes.length,
              requestedCategory: category,
              elementTypes: category === 'all' ? byCategory : elementTypes,
              categories: Object.keys(byCategory).map(cat => ({
                name: cat,
                count: byCategory[cat].length
              }))
            }, null, 2),
          },
        ],
      };
    } catch (error) {
      console.error('[ERROR] Failed to list element types:', error);
      throw error;
    }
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