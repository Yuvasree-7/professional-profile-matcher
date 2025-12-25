// Wrap everything in an IIFE to prevent global scope pollution
(function() {
  // Search state management
  let searchController = null;
  const SEARCH_DEBOUNCE = 150; // Reduced from 300ms for faster response

  /* ==================== CONFIGURATION ==================== */
  
  // Initialize Supabase client
  const supabase = window.supabase || supabase.createClient(
    'https://wydxflkgghhtthjwvtwg.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind5ZHhmbGtnZ2hodHRoand2dHdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUzNDMwNDMsImV4cCI6MjA4MDkxOTA0M30.zNR-pdspSi0gzUeLi1D9TK-BrOKS4ancIK4fajUl34Q'
  );
  window.supabase = supabase;

  /* ==================== DOM ELEMENTS ==================== */
  
  const profileForm = document.getElementById("profileForm");
  // API Configuration
  const API_BASE_URL = 'http://localhost:3002';

  const searchBtn = document.getElementById("searchBtn");
  const searchQuery = document.getElementById("searchQuery");
  const searchResults = document.getElementById("searchResults");
  const extractTagsBtn = document.getElementById("extractTagsBtn");
  const tagsContainer = document.getElementById("tagsContainer");
  const generatedTagsSection = document.getElementById("generatedTags");

  let currentTags = [];

  /* ==================== INITIALIZE APP ==================== */
  
  document.addEventListener("DOMContentLoaded", () => {
    console.log("🚀 Initializing app...");
    setupEventListeners();
    console.log("✅ App initialized");
  });

  /* ==================== EVENT LISTENERS ==================== */
  
  function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }

  function setupEventListeners() {
    // Tag extraction
    extractTagsBtn?.addEventListener("click", async () => {
      const descEl = document.getElementById("description");
      const description = descEl?.value.trim();
      if (!description) {
        showNotification("⚠️ Please enter a description first", "error");
        return;
      }
      
      if (description.length < 10) {
        showNotification("⚠️ Description is too short. Please add more details.", "error");
        return;
      }
      
      await extractAndDisplayTags(description);
    });

    // Save profile
    profileForm?.addEventListener("submit", saveProfile);

    // Real-time search with debounce
    const debouncedSearch = debounce(() => {
      handleSearch();
    }, SEARCH_DEBOUNCE);
    
    // Real-time search on input
    searchQuery?.addEventListener('input', (e) => {
      const query = e.target.value.trim();
      
      // Cancel previous search
      if (searchController) {
        searchController.abort();
      }
      
      if (query.length > 0) {
        searchController = new AbortController();
        showLoadingState(query);
        debouncedSearch();
      } else {
        if (searchResults) searchResults.innerHTML = '';
      }
    });

    // Search button click
    searchBtn?.addEventListener("click", () => {
      const query = searchQuery?.value.trim();
      if (query) {
        if (searchController) {
          searchController.abort();
        }
        searchController = new AbortController();
        showLoadingState(query);
        handleSearch();
      }
    });
    
    // Enter key
    searchQuery?.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        const query = searchQuery?.value.trim();
        if (query) {
          if (searchController) {
            searchController.abort();
          }
          searchController = new AbortController();
          showLoadingState(query);
          handleSearch();
        }
      }
    });
  }

  /* ============================================================
     IMPROVED TAG EXTRACTION
     ============================================================ */

  async function extractAndDisplayTags(description) {
    const button = extractTagsBtn;
    const originalText = button?.textContent;

    try {
      if (button) {
        button.disabled = true;
        button.textContent = "🤖 Extracting tags...";
        button.classList.add("opacity-75", "cursor-not-allowed");
      }

      console.log('🔍 Starting tag extraction...');
      console.log('📝 Description length:', description.length);
      
      const response = await fetch(`${API_BASE_URL}/api/generate-tags`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: description })
      });

      console.log('📡 Response status:', response.status);
      
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        const text = await response.text();
        console.error('❌ Non-JSON response:', text.substring(0, 200));
        throw new Error('Server returned an invalid response');
      }

      const result = await response.json();
      console.log('✅ Server response:', result);

      if (!response.ok) {
        throw new Error(result.error || `Server error: ${response.status}`);
      }

      // Extract tags from categorized response
      const roles = Array.isArray(result.roles) ? result.roles : [];
      const skills = Array.isArray(result.skills) ? result.skills : [];
      const locations = Array.isArray(result.locations) ? result.locations : [];
      
      // Combine all tags with category prefixes for better UX
      const allTags = [
        ...roles.map(r => ({ text: r, category: 'role' })),
        ...skills.map(s => ({ text: s, category: 'skill' })),
        ...locations.map(l => ({ text: l, category: 'location' }))
      ];

      console.log('🏷️ Total extracted tags:', allTags.length);
      console.log('   Roles:', roles.length, 'Skills:', skills.length, 'Locations:', locations.length);

      if (allTags.length === 0) {
        throw new Error("No tags could be extracted. Please try with a more detailed description.");
      }

      currentTags = allTags;
      displayGeneratedTags(allTags);
      
      showNotification(`✨ Extracted ${allTags.length} tags (${roles.length} roles, ${skills.length} skills, ${locations.length} locations)`, "success");

    } catch (err) {
      console.error("❌ Tag extraction failed:", err);
      showNotification(err.message || "Failed to extract tags. Please try again.", "error");
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
        button.classList.remove("opacity-75", "cursor-not-allowed");
      }
    }
  }

  /* ============================================================
     DISPLAY TAGS WITH CATEGORIES
     ============================================================ */

  function displayGeneratedTags(tags) {
    if (!tagsContainer) {
      console.error('❌ tagsContainer not found');
      return;
    }

    tagsContainer.innerHTML = "";

    if (!Array.isArray(tags) || tags.length === 0) {
      console.warn('⚠️ No tags to display');
      return;
    }

    // Category colors
    const categoryColors = {
      role: 'bg-purple-100 text-purple-800 border-purple-300',
      skill: 'bg-blue-100 text-blue-800 border-blue-300',
      location: 'bg-green-100 text-green-800 border-green-300'
    };

    const categoryIcons = {
      role: '👤',
      skill: '💼',
      location: '📍'
    };

    tags.forEach((tag, index) => {
      const tagText = typeof tag === 'string' ? tag : tag.text;
      const category = typeof tag === 'object' ? tag.category : 'skill';
      const colorClass = categoryColors[category] || categoryColors.skill;
      const icon = categoryIcons[category] || categoryIcons.skill;

      const div = document.createElement("div");
      div.className = `inline-flex items-center ${colorClass} text-sm px-3 py-1.5 rounded-full mr-2 mb-2 border-2 transition-all hover:shadow-md`;
      div.innerHTML = `
        <span class="mr-1">${icon}</span>
        <span class="font-medium">${escapeHtml(tagText)}</span>
        <button
          type="button"
          onclick="window.removeTag(${index})"
          class="ml-2 text-current hover:text-red-600 font-bold text-lg leading-none"
          title="Remove tag"
        >
          ×
        </button>
      `;
      tagsContainer.appendChild(div);
    });

    if (generatedTagsSection) {
      generatedTagsSection.classList.remove("hidden");
    }
  }

  /* ============================================================
     REMOVE TAG
     ============================================================ */

  window.removeTag = function(index) {
    if (!Array.isArray(currentTags) || index < 0 || index >= currentTags.length) {
      console.error('❌ Invalid tag index');
      return;
    }

    const removedTag = currentTags[index];
    const tagText = typeof removedTag === 'string' ? removedTag : removedTag.text;
    
    currentTags.splice(index, 1);
    displayGeneratedTags(currentTags);

    showNotification(`🗑️ Removed "${tagText}"`, "info");

    if (currentTags.length === 0 && generatedTagsSection) {
      generatedTagsSection.classList.add("hidden");
    }
  };

  /* ============================================================
     SAVE PROFILE
     ============================================================ */

  async function saveProfile(e) {
    e.preventDefault();

    const saveButton = profileForm?.querySelector('button[type="submit"]');
    const originalText = saveButton?.textContent;

    try {
      if (saveButton) {
        saveButton.disabled = true;
        saveButton.textContent = "💾 Saving...";
        saveButton.classList.add("opacity-75", "cursor-not-allowed");
      }

      const formData = new FormData(profileForm);
      const name = (formData.get("name") || "").trim();
      const skillsRaw = (formData.get("skills") || "").trim();
      const location = (formData.get("location") || "").trim();
      const description = (formData.get("description") || "").trim();

      // Validation
      if (!name || !skillsRaw || !location || !description) {
        throw new Error("⚠️ Please fill in all fields");
      }

      if (!currentTags.length) {
        throw new Error('⚠️ Please extract tags first by clicking "Extract Tags"');
      }

      // Process skills
      const skills = skillsRaw
        .split(",")
        .map(s => s.trim().toLowerCase())
        .filter(Boolean)
        .filter((s, i, arr) => arr.indexOf(s) === i); // Deduplicate

      // Extract tag text only
      const tags = currentTags
        .map(t => typeof t === 'string' ? t : t.text)
        .map(t => t.toLowerCase())
        .filter(Boolean)
        .filter((t, i, arr) => arr.indexOf(t) === i); // Deduplicate

      console.log('💾 Saving profile:', { name, skills: skills.length, location, tags: tags.length });

      // Send to server
      const response = await fetch(`${API_BASE_URL}/api/save-profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          skills,
          location: location.toLowerCase(),
          description,
          tags
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Failed to save profile');
      }

      console.log("✅ Profile saved:", result.data);
      showNotification("✅ Profile saved successfully!", "success");

      // Reset form
      profileForm.reset();
      currentTags = [];
      tagsContainer.innerHTML = "";
      if (generatedTagsSection) {
        generatedTagsSection.classList.add("hidden");
      }

    } catch (err) {
      console.error("❌ Save error:", err);
      showNotification(err.message || "Failed to save profile", "error");
    } finally {
      if (saveButton) {
        saveButton.disabled = false;
        saveButton.textContent = originalText;
        saveButton.classList.remove("opacity-75", "cursor-not-allowed");
      }
    }
  }

  /* ============================================================
     IMPROVED REAL-TIME SEARCH
     ============================================================ */

  function showLoadingState(query) {
    if (!searchResults) return;
    
    searchResults.innerHTML = `
      <div class="flex items-center justify-center py-8">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mr-3"></div>
        <span class="text-blue-600 font-medium">Searching for "${escapeHtml(query)}"...</span>
      </div>
    `;
  }

  async function handleSearch() {
    const query = searchQuery?.value.trim();
    if (!query) {
      if (searchResults) {
        searchResults.innerHTML = '<p class="text-gray-500 text-center py-8">Enter a search term to find profiles</p>';
      }
      return;
    }

    const currentController = searchController;

    try {
      const response = await fetch(`${API_BASE_URL}/api/search?q=${encodeURIComponent(query)}`, {
        signal: currentController?.signal,
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache'
        }
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Search failed');
      }
      
      const data = await response.json();
      
      console.log('Raw search results:', data.results);
      
      // Process results to include match information
      const processedResults = data.results.map(profile => {
        // Log the raw _matchedTags from the server
        console.log('Profile raw _matchedTags:', profile._matchedTags);
        
        // Combine all matched tags into a single array
        const matchedTags = [
          ...(profile._matchedTags?.skills || []),
          ...(profile._matchedTags?.locations || []),
          ...(profile._matchedTags?.names || [])
        ];
        
        console.log('Combined matchedTags:', matchedTags);
        
        // Calculate a score based on the number of matched tags
        const score = matchedTags.length * 10; // 10 points per matched tag
        
        const processedProfile = {
          ...profile,
          matchScore: Math.min(profile._matchPercentage || score, 100), // Use the higher of the two scores, capped at 100
          matchedTags,
          matchedSkills: profile._matchedTags?.skills || [],
          matchedLocations: profile._matchedTags?.locations || [],
          matchedNames: profile._matchedTags?.names || []
        };
        
        console.log('Processed profile:', processedProfile);
        return processedProfile;
      });
      
      // Only update if this is still the current search
      if (searchQuery?.value.trim() === query && searchResults && currentController === searchController) {
        if (processedResults.length > 0) {
          displaySearchResults(processedResults, query);
        } else {
          searchResults.innerHTML = `
            <div class="text-center py-12">
              <div class="text-6xl mb-4">🔍</div>
              <p class="text-gray-600 text-lg mb-2">No profiles found for "${escapeHtml(query)}"</p>
              <p class="text-gray-400 text-sm mt-2">Try different keywords like skills, roles, or locations</p>
            </div>
          `;
        }
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      
      console.error("❌ Search error:", error);
      if (searchResults && currentController === searchController) {
        searchResults.innerHTML = `
          <div class="text-center py-8">
            <div class="text-red-500 mb-2">
              <p class="font-semibold">Search failed</p>
              <p class="text-sm">${escapeHtml(error.message || 'Unknown error')}</p>
            </div>
            <button 
              onclick="location.reload()" 
              class="mt-4 px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              Retry
            </button>
          </div>
        `;
      }
    }
  }

  /* ============================================================
     DISPLAY SEARCH RESULTS
     ============================================================ */

  function displaySearchResults(profiles, searchTerm) {
    console.log('Displaying search results for term:', searchTerm);
    console.log('Profiles to display:', profiles);
    
    if (!searchResults) return;

    if (!profiles.length) {
      searchResults.innerHTML = `
        <div class="text-center py-12">
          <div class="text-6xl mb-4">😕</div>
          <p class="text-gray-500 text-lg">No profiles found for "${escapeHtml(searchTerm)}"</p>
          <p class="text-gray-400 text-sm mt-2">Try different skills, roles, or locations</p>
        </div>
      `;
      return;
    }

    searchResults.innerHTML = `
      <div class="mb-6 flex justify-between items-center">
        <p class="text-sm text-gray-600 font-semibold">
          Found ${profiles.length} matching profile${profiles.length !== 1 ? 's' : ''}
        </p>
        <p class="text-xs text-gray-500">
          Sorted by relevance
        </p>
      </div>
      <div class="space-y-4">
        ${profiles.map(profile => {
          // Get all matched tags for highlighting
          const allMatchedTags = new Set((profile.matchedTags || []).map(t => t.toLowerCase()));
          
          return `
            <div class="bg-white p-6 rounded-lg shadow-md border-2 border-gray-200 hover:border-blue-400 hover:shadow-xl transition-all duration-200">
              <div class="mb-4">
                <h3 class="text-xl font-bold text-gray-900 mb-1">
                  ${allMatchedTags.has(profile.name?.toLowerCase()) ? 
                    `<span class="bg-yellow-100 px-1">${escapeHtml(profile.name)}</span>` : 
                    escapeHtml(profile.name)}
                </h3>
                <p class="text-sm text-gray-500 flex items-center">
                  <span class="mr-1">📍</span>
                  ${allMatchedTags.has(profile.location?.toLowerCase()) ?
                    `<span class="bg-yellow-100 px-1">${escapeHtml(profile.location)}</span>` :
                    escapeHtml(profile.location)}
                </p>
              </div>

              ${Array.isArray(profile.skills) && profile.skills.length > 0 ? `
                <div class="mb-3">
                  <p class="text-blue-600 font-semibold flex items-center">
                    <span class="mr-2">💼</span>
                    ${profile.skills.map(skill => {
                      const isMatched = allMatchedTags.has(skill.toLowerCase());
                      return isMatched ? 
                        `<span class="bg-yellow-100 px-1 mx-0.5">${escapeHtml(skill)}</span>` : 
                        escapeHtml(skill);
                    }).join(" • ")}
                  </p>
                </div>
              ` : ""}

              <p class="text-gray-700 mb-4 leading-relaxed">${escapeHtml(profile.description)}</p>

              ${profile.matchedTags?.length ? `
                <div class="mt-4 pt-4 border-t border-gray-200">
                  <p class="text-xs text-gray-500 font-semibold mb-2 flex items-center">
                    <span class="mr-1">🏷️</span>
                    Matched Tags
                  </p>
                  <div class="flex flex-wrap gap-2">
                    ${profile.matchedTags.map(tag => `
                      <span class="bg-blue-600 text-white text-xs px-3 py-1.5 rounded-full font-bold shadow-md">
                        ${escapeHtml(tag)} ✓
                      </span>
                    `).join("")}
                  </div>
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  /* ============================================================
     UTILITIES
     ============================================================ */

  function showNotification(message, type = "info") {
    const existing = document.querySelector(".notification");
    if (existing) existing.remove();

    const colors = {
      success: "bg-green-500",
      error: "bg-red-500",
      info: "bg-blue-500",
      warning: "bg-yellow-500"
    };

    const div = document.createElement("div");
    div.className = `notification fixed top-4 right-4 px-6 py-3 rounded-lg shadow-lg z-50 ${colors[type] || colors.info} text-white font-semibold animate-slide-in`;

    div.textContent = message;
    document.body.appendChild(div);
    
    setTimeout(() => {
      div.classList.add('animate-slide-out');
      setTimeout(() => div.remove(), 300);
    }, 4000);
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text || "";
    return div.innerHTML;
  }

  console.log("✅ app.js loaded successfully");

})();