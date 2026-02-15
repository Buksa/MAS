/**
 * MAS Performance Monitor
 * Advanced performance monitoring and optimization for Movian plugins
 */

var MASPerformanceMonitor = {
  // Configuration
  config: {
    memoryThreshold: 1000000,    // 1MB
    objectThreshold: 100,          // 100 objects
    checkInterval: 30000,          // 30 seconds
    gcThreshold: 5000000,         // 5MB
    enableAutoOptimization: true,
    enableLogging: true
  },
  
  // State tracking
  state: {
    plugins: new Map(),
    system: {
      totalMemory: 0,
      totalObjects: 0,
      lastGC: 0,
      gcCount: 0
    },
    alerts: [],
    performance: {
      avgResponseTime: 0,
      errorCount: 0,
      lastCheck: Date.now()
    }
  },
  
  // Initialize monitor
  init: function(config) {
    if(config) {
      // Merge configuration
      for(var key in config) {
        this.config[key] = config[key];
      }
    }
    
    console.log('MAS Performance Monitor: Starting...');
    console.log('Configuration:', this.config);
    
    // Start monitoring
    this.startMonitoring();
    
    console.log('MAS Performance Monitor: Started');
  },
  
  // Start monitoring loop
  startMonitoring: function() {
    // Initial check
    this.performCheck();
    
    // Set up recurring checks
    this.monitorInterval = setInterval(this.performCheck.bind(this), this.config.checkInterval);
    
    // Set up performance tracking
    this.startPerformanceTracking();
  },
  
  // Perform comprehensive check
  performCheck: function() {
    var startTime = Date.now();
    
    this.checkPluginPerformance()
      .then(this.checkSystemHealth.bind(this))
      .then(this.analyzePerformance.bind(this))
      .then(this.optimizeIfNeeded.bind(this))
      .then(function() {
        var duration = Date.now() - startTime;
        this.updatePerformanceMetrics(duration);
      }.bind(this))
      .catch(function(err) {
        console.error('MAS Performance Monitor: Check failed:', err);
      });
  },
  
  // Check plugin performance
  checkPluginPerformance: function() {
    return new Promise(function(resolve, reject) {
      http.request('http://localhost:42000/api/ecmascript/stats', 
      function(err, response) {
        if(err) {
          reject(err);
          return;
        }
        
        var stats = response.body.toString();
        var pluginData = this.parsePluginStats(stats);
        
        // Update plugin state
        pluginData.forEach(function(plugin) {
          this.state.plugins.set(plugin.name, plugin);
          
          // Check for alerts
          this.checkPluginAlerts(plugin);
        }.bind(this));
        
        resolve();
      }.bind(this));
    }.bind(this));
  },
  
  // Parse plugin statistics
  parsePluginStats: function(stats) {
    var plugins = [];
    var blocks = stats.split('---');
    
    blocks.forEach(function(block) {
      if(block.includes('Loaded from') && block.includes('Memory usage')) {
        var plugin = this.parsePluginBlock(block);
        if(plugin) {
          plugins.push(plugin);
        }
      }
    }.bind(this));
    
    return plugins;
  },
  
  // Parse individual plugin block
  parsePluginBlock: function(block) {
    var name = block.match(/--- (.+?) @/);
    var path = block.match(/Loaded from (.+)/);
    var memory = block.match(/Memory usage, current: (\d+)/);
    var peakMemory = block.match(/peak: (\d+)/);
    var objects = block.match(/Rooted Ecmascript objects: (\d+)/);
    var nativeInstances = block.match(/Native objects referenced:/);
    
    if(!name) return null;
    
    var plugin = {
      name: name[1],
      path: path ? path[1].trim() : 'Unknown',
      memory: {
        current: memory ? parseInt(memory[1]) : 0,
        peak: peakMemory ? parseInt(peakMemory[1]) : 0
      },
      objects: {
        rooted: objects ? parseInt(objects[1]) : 0,
        native: this.parseNativeInstances(nativeInstances)
      },
      resources: this.parseResources(block),
      lastCheck: Date.now(),
      status: 'healthy'
    };
    
    // Determine status
    if(plugin.memory.current > this.config.memoryThreshold) {
      plugin.status = 'warning';
    }
    
    if(plugin.objects.rooted > this.config.objectThreshold) {
      plugin.status = 'critical';
    }
    
    return plugin;
  },
  
  // Parse native instances
  parseNativeInstances: function(nativeBlock) {
    if(!nativeBlock) return {};
    
    var instances = {};
    var lines = nativeBlock[0].split('\n');
    
    lines.forEach(function(line) {
      var match = line.match(/(\w+): (\d+) active/);
      if(match) {
        instances[match[1]] = parseInt(match[2]);
      }
    });
    
    return instances;
  },
  
  // Parse resources
  parseResources: function(block) {
    var resources = [];
    var lines = block.split('\n');
    
    lines.forEach(function(line) {
      line = line.trim();
      if(line.includes('propsub') || line.includes('route:') || line.includes('service:')) {
        resources.push(line);
      }
    });
    
    return resources;
  },
  
  // Check for plugin alerts
  checkPluginAlerts: function(plugin) {
    var alerts = [];
    
    // Memory alerts
    if(plugin.memory.current > this.config.memoryThreshold) {
      alerts.push({
        type: 'memory',
        severity: plugin.memory.current > this.config.gcThreshold ? 'critical' : 'warning',
        message: 'High memory usage: ' + plugin.memory.current + ' bytes',
        plugin: plugin.name,
        threshold: this.config.memoryThreshold,
        current: plugin.memory.current
      });
    }
    
    // Object alerts
    if(plugin.objects.rooted > this.config.objectThreshold) {
      alerts.push({
        type: 'objects',
        severity: 'critical',
        message: 'High object count: ' + plugin.objects.rooted,
        plugin: plugin.name,
        threshold: this.config.objectThreshold,
        current: plugin.objects.rooted
      });
    }
    
    // Memory leak detection
    if(plugin.memory.current > plugin.memory.peak * 1.5) {
      alerts.push({
        type: 'leak',
        severity: 'critical',
        message: 'Possible memory leak detected',
        plugin: plugin.name,
        current: plugin.memory.current,
        peak: plugin.memory.peak
      });
    }
    
    // Add alerts to state
    if(alerts.length > 0) {
      this.state.alerts = this.state.alerts.concat(alerts);
      
      // Log alerts
      alerts.forEach(function(alert) {
        this.logAlert(alert);
      }.bind(this));
    }
  },
  
  // Log alert
  logAlert: function(alert) {
    if(!this.config.enableLogging) return;
    
    var timestamp = new Date().toISOString();
    var severity = alert.severity.toUpperCase();
    console.log('[' + timestamp + '] [' + severity + '] ' + alert.message);
    
    if(alert.plugin) {
      console.log('  Plugin: ' + alert.plugin);
    }
    
    if(alert.current !== undefined) {
      console.log('  Current: ' + alert.current);
    }
    
    if(alert.threshold !== undefined) {
      console.log('  Threshold: ' + alert.threshold);
    }
  },
  
  // Check system health
  checkSystemHealth: function() {
    return new Promise(function(resolve, reject) {
      http.request('http://localhost:42000/api/prop/global', 
      function(err, response) {
        if(err) {
          reject(err);
          return;
        }
        
        // System is accessible
        this.state.system.lastCheck = Date.now();
        
        // Check for system-wide issues
        this.checkSystemAlerts();
        
        resolve();
      }.bind(this));
    }.bind(this));
  },
  
  // Check system-wide alerts
  checkSystemAlerts: function() {
    var totalMemory = 0;
    var totalObjects = 0;
    
    // Calculate totals
    this.state.plugins.forEach(function(plugin) {
      totalMemory += plugin.memory.current;
      totalObjects += plugin.objects.rooted;
    });
    
    this.state.system.totalMemory = totalMemory;
    this.state.system.totalObjects = totalObjects;
    
    // System-wide alerts
    if(totalMemory > this.config.gcThreshold * 2) {
      this.logAlert({
        type: 'system_memory',
        severity: 'critical',
        message: 'Critical system memory usage: ' + totalMemory + ' bytes',
        current: totalMemory,
        threshold: this.config.gcThreshold * 2
      });
    }
  },
  
  // Analyze performance
  analyzePerformance: function() {
    return new Promise(function(resolve) {
      // Calculate performance metrics
      var now = Date.now();
      var timeSinceLastCheck = now - this.state.performance.lastCheck;
      
      // Update performance data
      this.state.performance.lastCheck = now;
      
      // Analyze trends
      this.analyzeTrends();
      
      resolve();
    }.bind(this));
  },
  
  // Analyze performance trends
  analyzeTrends: function() {
    var plugins = Array.from(this.state.plugins.values());
    
    plugins.forEach(function(plugin) {
      // Memory growth trend
      if(plugin.memory.current > plugin.memory.peak * 0.8) {
        this.logAlert({
          type: 'trend',
          severity: 'warning',
          message: 'Plugin ' + plugin.name + ' approaching memory peak',
          plugin: plugin.name,
          current: plugin.memory.current,
          peak: plugin.memory.peak
        });
      }
    }.bind(this));
  },
  
  // Optimize if needed
  optimizeIfNeeded: function() {
    return new Promise(function(resolve) {
      if(!this.config.enableAutoOptimization) {
        resolve();
        return;
      }
      
      var optimizations = [];
      
      // Check if GC is needed
      if(this.state.system.totalMemory > this.config.gcThreshold) {
        optimizations.push({
          type: 'gc',
          reason: 'High memory usage',
          action: 'triggerGC'
        });
      }
      
      // Perform optimizations
      if(optimizations.length > 0) {
        this.performOptimizations(optimizations)
          .then(resolve);
      } else {
        resolve();
      }
    }.bind(this));
  },
  
  // Perform optimizations
  performOptimizations: function(optimizations) {
    return new Promise(function(resolve) {
      var promises = [];
      
      optimizations.forEach(function(opt) {
        if(opt.action === 'triggerGC') {
          promises.push(this.triggerGarbageCollection());
        }
      }.bind(this));
      
      Promise.all(promises).then(function() {
        console.log('MAS Performance Monitor: Optimizations completed');
        resolve();
      });
    }.bind(this));
  },
  
  // Trigger garbage collection
  triggerGarbageCollection: function() {
    return new Promise(function(resolve) {
      console.log('MAS Performance Monitor: Triggering garbage collection...');
      
      http.request('http://localhost:42000/api/ecmascript/gc', 
      function(err, response) {
        if(err) {
          console.error('MAS Performance Monitor: GC failed:', err);
        } else {
          console.log('MAS Performance Monitor: GC completed');
          this.state.system.lastGC = Date.now();
          this.state.system.gcCount++;
        }
        resolve();
      }.bind(this));
    }.bind(this));
  },
  
  // Update performance metrics
  updatePerformanceMetrics: function(responseTime) {
    var metrics = this.state.performance;
    
    // Update average response time
    if(metrics.avgResponseTime === 0) {
      metrics.avgResponseTime = responseTime;
    } else {
      metrics.avgResponseTime = (metrics.avgResponseTime + responseTime) / 2;
    }
    
    // Log performance
    if(this.config.enableLogging) {
      console.log('MAS Performance Monitor: Check completed in ' + responseTime + 'ms');
    }
  },
  
  // Start performance tracking
  startPerformanceTracking: function() {
    // Track long-term performance
    this.performanceInterval = setInterval(function() {
      this.generatePerformanceReport();
    }.bind(this), 300000); // Every 5 minutes
  },
  
  // Generate performance report
  generatePerformanceReport: function() {
    var report = {
      timestamp: new Date().toISOString(),
      system: this.state.system,
      plugins: Array.from(this.state.plugins.entries()).map(function([name, plugin]) {
        return { name: name, plugin: plugin };
      }),
      performance: this.state.performance,
      alerts: this.state.alerts.slice(-10) // Last 10 alerts
    };
    
    console.log('=== MAS Performance Report ===');
    console.log('Timestamp:', report.timestamp);
    console.log('System Memory:', report.system.totalMemory + ' bytes');
    console.log('System Objects:', report.system.totalObjects);
    console.log('GC Count:', report.system.gcCount);
    console.log('Avg Response Time:', report.performance.avgResponseTime + 'ms');
    console.log('Recent Alerts:', report.alerts.length);
    
    return report;
  },
  
  // Get current status
  getStatus: function() {
    return {
      config: this.config,
      state: this.state,
      uptime: Date.now() - (this.state.performance.lastCheck || Date.now())
    };
  },
  
  // Stop monitoring
  stop: function() {
    if(this.monitorInterval) {
      clearInterval(this.monitorInterval);
    }
    
    if(this.performanceInterval) {
      clearInterval(this.performanceInterval);
    }
    
    console.log('MAS Performance Monitor: Stopped');
  },
  
  // Reset alerts
  resetAlerts: function() {
    this.state.alerts = [];
    console.log('MAS Performance Monitor: Alerts reset');
  }
};

// Export for use
if(typeof module !== 'undefined' && module.exports) {
  module.exports = MASPerformanceMonitor;
} else {
  // Global availability
  this.MASPerformanceMonitor = MASPerformanceMonitor;
}

// Auto-start if configured
if(typeof window !== 'undefined' && window.MAS_AUTO_START) {
  MASPerformanceMonitor.init();
}
