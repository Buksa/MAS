/**
 * MAS v2.0 Screenshot Manager
 * Complete screenshot management system for Movian
 */

const MAS = {
  baseURL: 'http://localhost:42000/api',
  
  /**
   * Take a local screenshot
   * @returns {Promise<string>} URL to local screenshot
   */
  takeLocalScreenshot: async function() {
    const response = await fetch(`${this.baseURL}/screenshot/local`);
    const text = await response.text();
    
    if (!response.ok) {
      throw new Error(`Screenshot failed: ${text}`);
    }
    
    // Extract redirect URL from HTML response
    const match = text.match(/href="([^"]+)"/);
    return match ? match[1] : null;
  },
  
  /**
   * Take a screenshot and upload to Imgur
   * @returns {Promise<string>} Imgur URL
   */
  takeImgurScreenshot: async function() {
    const response = await fetch(`${this.baseURL}/screenshot`);
    const text = await response.text();
    
    if (!response.ok) {
      throw new Error(`Imgur upload failed: ${text}`);
    }
    
    // Extract redirect URL from HTML response
    const match = text.match(/href="([^"]+)"/);
    return match ? match[1] : null;
  },
  
  /**
   * List available screenshots
   * @returns {Promise<Array>} Array of screenshot filenames
   */
  listScreenshots: async function() {
    const response = await fetch(`${this.baseURL}/screenshots`);
    const text = await response.text();
    
    if (!response.ok) {
      throw new Error(`Failed to list screenshots: ${text}`);
    }
    
    try {
      const data = JSON.parse(text);
      return data.screenshots || [];
    } catch (e) {
      console.error('Failed to parse screenshot list:', e);
      return [];
    }
  },
  
  /**
   * Get screenshot image data
   * @param {string} filename - Screenshot filename
   * @returns {Promise<Blob>} Image data as blob
   */
  getScreenshot: async function(filename) {
    const response = await fetch(`${this.baseURL}/image/${filename}`);
    
    if (!response.ok) {
      throw new Error(`Failed to get screenshot: ${filename}`);
    }
    
    return await response.blob();
  },
  
  /**
   * Get screenshot as base64
   * @param {string} filename - Screenshot filename
   * @returns {Promise<string>} Base64 image data
   */
  getScreenshotBase64: async function(filename) {
    const blob = await this.getScreenshot(filename);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  },
  
  /**
   * Delete a screenshot
   * @param {string} filename - Screenshot filename
   * @returns {Promise<boolean>} Success status
   */
  deleteScreenshot: async function(filename) {
    // This would need to be implemented in Movian API
    console.log(`Delete screenshot ${filename} - not implemented yet`);
    return false;
  },
  
  /**
   * Auto-capture with error handling
   * @param {Object} options - Capture options
   */
  autoCapture: async function(options = {}) {
    const {
      interval = 30000,        // 30 seconds
      maxScreenshots = 100,     // Maximum screenshots to keep
      onError = null,           // Error callback
      onSuccess = null          // Success callback
    } = options;
    
    const capture = async () => {
      try {
        const url = await this.takeLocalScreenshot();
        console.log('Screenshot captured:', url);
        
        if (onSuccess) onSuccess(url);
        
        // Clean up old screenshots
        await this.cleanup(maxScreenshots);
        
      } catch (error) {
        console.error('Screenshot capture failed:', error);
        if (onError) onError(error);
      }
    };
    
    // Initial capture
    await capture();
    
    // Set up interval
    return setInterval(capture, interval);
  },
  
  /**
   * Clean up old screenshots
   * @param {number} maxToKeep - Maximum screenshots to keep
   */
  cleanup: async function(maxToKeep = 100) {
    try {
      const screenshots = await this.listScreenshots();
      
      if (screenshots.length > maxToKeep) {
        const toDelete = screenshots.slice(0, screenshots.length - maxToKeep);
        
        for (const filename of toDelete) {
          await this.deleteScreenshot(filename);
        }
        
        console.log(`Cleaned up ${toDelete.length} old screenshots`);
      }
    } catch (error) {
      console.error('Cleanup failed:', error);
    }
  },
  
  /**
   * Screenshot with analysis
   * @returns {Promise<Object>} Screenshot data with analysis
   */
  captureWithAnalysis: async function() {
    const startTime = Date.now();
    
    try {
      const url = await this.takeLocalScreenshot();
      const captureTime = Date.now() - startTime;
      
      // Get image dimensions
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });
      
      return {
        url: url,
        timestamp: new Date().toISOString(),
        captureTime: captureTime,
        width: img.width,
        height: img.height,
        aspectRatio: (img.width / img.height).toFixed(2)
      };
      
    } catch (error) {
      return {
        error: error.message,
        timestamp: new Date().toISOString(),
        captureTime: Date.now() - startTime
      };
    }
  },
  
  /**
   * Create screenshot gallery
   * @returns {Promise<string>} HTML gallery
   */
  createGallery: async function() {
    try {
      const screenshots = await this.listScreenshots();
      
      if (screenshots.length === 0) {
        return '<p>No screenshots available</p>';
      }
      
      let gallery = '<div class="screenshot-gallery">';
      
      for (const filename of screenshots) {
        const url = `${this.baseURL}/image/${filename}`;
        gallery += `
          <div class="screenshot-item">
            <img src="${url}" alt="${filename}" />
            <div class="screenshot-info">
              <span class="filename">${filename}</span>
              <button onclick="MAS.viewScreenshot('${filename}')">View</button>
              <button onclick="MAS.deleteScreenshot('${filename}')">Delete</button>
            </div>
          </div>
        `;
      }
      
      gallery += '</div>';
      return gallery;
      
    } catch (error) {
      return `<p>Error creating gallery: ${error.message}</p>`;
    }
  },
  
  /**
   * View screenshot in modal
   * @param {string} filename - Screenshot filename
   */
  viewScreenshot: async function(filename) {
    try {
      const url = `${this.baseURL}/image/${filename}`;
      window.open(url, '_blank');
    } catch (error) {
      console.error('Failed to view screenshot:', error);
    }
  }
};

// Export for use in plugins
if (typeof module !== 'undefined' && module.exports) {
  module.exports = MAS;
}

// Auto-initialize if in browser
if (typeof window !== 'undefined') {
  window.MASScreenshot = MAS;
}
