/**
 * MAS API Integration Examples
 * Complete examples for Movian API integration
 */

// ===== HTTP API CLIENT =====
var MASAPIClient = {
  baseURL: 'http://localhost:42000/api',
  
  // Generic request method
  request: function(endpoint, method, data, callback) {
    var url = this.baseURL + endpoint;
    var options = {
      method: method || 'GET'
    };
    
    if(data) {
      options.body = data;
    }
    
    http.request(url, options, callback);
  },
  
  // Property tree access
  getProperty: function(path, callback) {
    this.request('/prop/' + path, 'GET', null, function(err, response) {
      if(err) return callback(err);
      callback(null, response.body.toString());
    });
  },
  
  // Set property value
  setProperty: function(path, value, callback) {
    var data = 'value=' + encodeURIComponent(value);
    this.request('/prop/' + path, 'POST', data, callback);
  },
  
  // Send action to property
  sendAction: function(propertyPath, action, callback) {
    var data = 'action=' + encodeURIComponent(action);
    this.request('/prop/' + propertyPath, 'POST', data, callback);
  },
  
  // Get plugin statistics
  getPluginStats: function(callback) {
    this.request('/ecmascript/stats', 'GET', null, function(err, response) {
      if(err) return callback(err);
      callback(null, response.body.toString());
    });
  },
  
  // Trigger garbage collection
  triggerGC: function(callback) {
    this.request('/ecmascript/gc', 'GET', null, function(err, response) {
      if(err) return callback(err);
      callback(null, response.body.toString());
    });
  },
  
  // Get torrent statistics
  getTorrentStats: function(callback) {
    this.request('/torrents', 'GET', null, function(err, response) {
      if(err) return callback(err);
      callback(null, response.body.toString());
    });
  },
  
  // Send remote control action
  sendRemoteAction: function(action, callback) {
    this.request('/input/action/' + action, 'GET', null, callback);
  },
  
  // Take screenshot
  takeScreenshot: function(callback) {
    this.request('/screenshot', 'GET', null, callback);
  }
};

// ===== STPP WEBSOCKET CLIENT =====
var MASSTPPClient = {
  ws: null,
  subscriptions: new Map(),
  nextSubId: 1,
  
  // Connect to STPP
  connect: function(callback) {
    this.ws = new WebSocket('ws://localhost:42000/api/stpp');
    
    this.ws.onopen = function() {
      console.log('STPP: Connected');
      this.send([0, 3, 0]); // HELLO
      if(callback) callback(null);
    }.bind(this);
    
    this.ws.onmessage = this.handleMessage.bind(this);
    this.ws.onerror = this.handleError.bind(this);
    this.ws.onclose = this.handleClose.bind(this);
  },
  
  // Send message
  send: function(data) {
    if(this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  },
  
  // Subscribe to property
  subscribe: function(path, callback) {
    var id = this.nextSubId++;
    this.subscriptions.set(id, { path: path, callback: callback });
    this.send([1, id, 0, path]);
    return id;
  },
  
  // Unsubscribe
  unsubscribe: function(id) {
    this.subscriptions.delete(id);
    this.send([2, id]);
  },
  
  // Handle incoming message
  handleMessage: function(event) {
    var msg = JSON.parse(event.data);
    
    switch(msg[0]) {
      case 0: // HELLO
        console.log('STPP: Hello received', msg);
        break;
        
      case 4: // NOTIFY
        var subId = msg[1];
        var value = msg[2];
        var sub = this.subscriptions.get(subId);
        if(sub && sub.callback) {
          sub.callback(value, sub.path);
        }
        break;
        
      default:
        console.log('STPP: Unknown message', msg);
    }
  },
  
  // Handle error
  handleError: function(err) {
    console.error('STPP: Error', err);
  },
  
  // Handle close
  handleClose: function() {
    console.log('STPP: Disconnected');
  }
};

// ===== MONITORING SYSTEM =====
var MASMonitor = {
  apiClient: MASAPIClient,
  stppClient: MASSTPPClient,
  stats: {
    plugins: new Map(),
    system: { memory: 0, uptime: 0 },
    media: { title: '', time: 0, status: '' }
  },
  
  // Initialize monitoring
  init: function() {
    console.log('MAS Monitor: Starting...');
    
    // Connect STPP
    this.stppClient.connect(function(err) {
      if(err) {
        console.error('MAS Monitor: STPP connection failed', err);
        return;
      }
      
      // Subscribe to key properties
      this.stppClient.subscribe('media.current.metadata.title', this.onMediaTitleChange.bind(this));
      this.stppClient.subscribe('media.current.currenttime', this.onMediaTimeChange.bind(this));
      this.stppClient.subscribe('media.current.playstatus', this.onMediaStatusChange.bind(this));
      this.stppClient.subscribe('global.navigators.current.currentpage.metadata.title', this.onNavigationChange.bind(this));
    });
    
    // Start HTTP monitoring
    this.startHTTPMonitoring();
    
    console.log('MAS Monitor: Started successfully');
  },
  
  // HTTP-based monitoring
  startHTTPMonitoring: function() {
    // Monitor plugin stats every 30 seconds
    setInterval(this.checkPluginStats.bind(this), 30000);
    
    // Monitor system health every 60 seconds
    setInterval(this.checkSystemHealth.bind(this), 60000);
  },
  
  // Check plugin statistics
  checkPluginStats: function() {
    this.apiClient.getPluginStats(function(err, stats) {
      if(err) {
        console.error('MAS Monitor: Failed to get plugin stats', err);
        return;
      }
      
      this.parsePluginStats(stats);
    }.bind(this));
  },
  
  // Parse plugin statistics
  parsePluginStats: function(stats) {
    var plugins = stats.split('---').filter(function(block) {
      return block.includes('Loaded from') && block.includes('Memory usage');
    });
    
    plugins.forEach(function(block) {
      var name = block.match(/--- (.+?) @/);
      var memory = block.match(/Memory usage, current: (\d+)/);
      var objects = block.match(/Rooted Ecmascript objects: (\d+)/);
      
      if(name && memory) {
        var pluginName = name[1];
        var memoryUsage = parseInt(memory[1]);
        var objectCount = parseInt(objects ? objects[1] : 0);
        
        this.stats.plugins.set(pluginName, {
          memory: memoryUsage,
          objects: objectCount,
          lastCheck: Date.now()
        });
        
        // Check for memory issues
        if(memoryUsage > 1000000) { // > 1MB
          console.warn('MAS Monitor: High memory in ' + pluginName + ': ' + memoryUsage + ' bytes');
          this.optimizeMemory();
        }
      }
    }.bind(this));
  },
  
  // Check system health
  checkSystemHealth: function() {
    this.apiClient.getProperty('global', function(err, globalProps) {
      if(err) {
        console.error('MAS Monitor: Failed to get global properties', err);
        return;
      }
      
      console.log('MAS Monitor: System health check - OK');
    });
  },
  
  // Media event handlers
  onMediaTitleChange: function(title) {
    this.stats.media.title = title;
    console.log('MAS Monitor: Media title changed:', title);
  },
  
  onMediaTimeChange: function(time) {
    this.stats.media.time = parseFloat(time);
    console.log('MAS Monitor: Media time:', time);
  },
  
  onMediaStatusChange: function(status) {
    this.stats.media.status = status;
    console.log('MAS Monitor: Media status changed:', status);
  },
  
  onNavigationChange: function(pageTitle) {
    console.log('MAS Monitor: Navigation changed to:', pageTitle);
  },
  
  // Optimize memory
  optimizeMemory: function() {
    console.log('MAS Monitor: Optimizing memory...');
    
    this.apiClient.triggerGC(function(err, result) {
      if(err) {
        console.error('MAS Monitor: Failed to trigger GC', err);
      } else {
        console.log('MAS Monitor: Memory optimization completed:', result);
      }
    });
  },
  
  // Get statistics
  getStats: function() {
    return {
      plugins: Array.from(this.stats.plugins.entries()).map(function([name, stats]) {
        return { name: name, stats: stats };
      }),
      system: this.stats.system,
      media: this.stats.media
    };
  }
};

// ===== ENHANCED PLUGIN TEMPLATE =====
var MASEnhancedPluginTemplate = {
  // Configuration
  config: {
    name: 'enhanced.plugin',
    title: 'Enhanced Plugin',
    version: '1.0.0',
    monitoring: true,
    autoOptimize: true
  },
  
  // Initialize plugin
  init: function() {
    console.log('Enhanced Plugin: Starting with MAS integration...');
    
    // Start monitoring if enabled
    if(this.config.monitoring) {
      MASMonitor.init();
    }
    
    // Setup routes
    this.setupRoutes();
    
    console.log('Enhanced Plugin: Started successfully');
  },
  
  // Setup routes
  setupRoutes: function() {
    // Main route
    new page.Route(this.config.name + ':start', function(page) {
      page.type = "directory";
      page.metadata.title = this.config.title;
      
      // Add monitoring status
      if(this.config.monitoring) {
        page.appendPassiveItem("label", { 
          title: "MAS Monitoring: Active"
        });
      }
      
      // Add content
      this.addContent(page);
      
      page.loading = false;
    }.bind(this));
  },
  
  // Add content to page
  addContent: function(page) {
    // Override in specific plugin
    page.appendItem(this.config.name + ':example', "directory", {
      title: "Example Content",
      icon: "example.png"
    });
  },
  
  // Enhanced video route with monitoring
  createVideoRoute: function(routePattern) {
    new page.Route(routePattern, function(page, videoId) {
      page.type = "video";
      page.metadata.title = "Video Playback";
      
      // Monitor playback start
      var startTime = Date.now();
      
      // Load video
      this.loadVideo(videoId, function(err, videoData) {
        if(err) {
          page.error(err);
          return;
        }
        
        // Create video params
        var params = {
          sources: [{
            url: videoData.url,
            mimetype: videoData.mimetype || "video/mp4"
          }],
          title: videoData.title,
          icon: videoData.icon
        };
        
        page.appendItem(
          "videoparams:" + JSON.stringify(params),
          "video",
          { title: videoData.title }
        );
        
        // Track playback
        if(this.config.monitoring) {
          console.log('Enhanced Plugin: Video loaded -', videoData.title);
          console.log('Enhanced Plugin: Load time:', Date.now() - startTime + 'ms');
        }
      }.bind(this));
    }.bind(this));
  },
  
  // Load video (override)
  loadVideo: function(videoId, callback) {
    // Override in specific plugin
    callback(null, {
      url: 'http://example.com/video.mp4',
      title: 'Example Video',
      icon: 'http://example.com/icon.png'
    });
  }
};

// ===== USAGE EXAMPLES =====

// Example 1: Basic monitoring
console.log('=== MAS API Integration Examples ===');
console.log('1. Starting basic monitoring...');

MASMonitor.init();

// Example 2: Check plugin stats
setTimeout(function() {
  console.log('2. Checking plugin stats...');
  MASMonitor.getStats();
}, 5000);

// Example 3: Get property via API
setTimeout(function() {
  console.log('3. Getting global properties...');
  MASAPIClient.getProperty('global/media/current', function(err, value) {
    if(err) {
      console.error('Failed to get property:', err);
    } else {
      console.log('Global media properties:', value);
    }
  });
}, 10000);

// Example 4: Send remote action
setTimeout(function() {
  console.log('4. Sending remote action...');
  MASAPIClient.sendRemoteAction('VolumeUp', function(err, result) {
    if(err) {
      console.error('Failed to send action:', err);
    } else {
      console.log('Action sent successfully');
    }
  });
}, 15000);

// Example 5: Take screenshot
setTimeout(function() {
  console.log('5. Taking screenshot...');
  MASAPIClient.takeScreenshot(function(err, result) {
    if(err) {
      console.error('Failed to take screenshot:', err);
    } else {
      console.log('Screenshot result:', result);
    }
  });
}, 20000);

console.log('MAS API Integration Examples loaded!');
