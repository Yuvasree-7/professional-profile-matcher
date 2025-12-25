require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const fetch = require('node-fetch');

const app = express();
const PORT = process.env.PORT || 3002;

// Initialize Supabase client
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY,
  {
    auth: {
      persistSession: false
    }
  }
);

// Middleware - Set up once at the beginning
app.use(cors({
  origin: '*', // Allow all origins for development
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: false
}));

// Handle preflight requests explicitly
app.options('*', cors());

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files from the client directory
app.use(express.static(path.join(__dirname, '../client')));

// =====================================================
// IMPROVED TAG EXTRACTION WITH BETTER FILTERING
// =====================================================
app.post('/api/generate-tags', async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ 
        success: false, 
        error: 'Invalid input: text is required' 
      });
    }

    const tags = await extractTagsWithLLM(text);
    res.json({ success: true, ...tags });
  } catch (error) {
    console.error('Tag generation error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to generate tags' 
    });
  }
});

async function extractTagsWithLLM(text) {
  try {
    const prompt = `You are an expert at extracting professional information. Analyze the text and extract ALL relevant tags in the following categories:

1. ROLES: Extract ALL specific job titles/roles (e.g., "Software Engineer", "Data Scientist")
   - DO NOT extract generic terms like "professional", "expert", or "specialist"
   - Extract ALL mentioned roles, not just the first few
   - If someone mentions they are a "designer", extract "Designer"
   - If they mention engineering, extract the specific type (e.g., "AI Engineer")
   - Example: "I'm a Senior Full Stack Developer and Team Lead" → ["Senior Full Stack Developer", "Team Lead"]

2. SKILLS: Extract ALL specific technical skills and tools:
   - Programming languages (Python, Java, etc.)
   - Technologies (React, Node.js, etc.)
   - Tools (Figma, Docker, etc.)
   - Technical domains (AI, Machine Learning, etc.)
   - DO NOT extract generic terms like "automation" without context
   - For "automation", extract specific tools if mentioned (e.g., "Selenium", "n8n")
   - Include ALL mentioned technologies, frameworks, and tools

3. LOCATIONS: Extract ALL specific places (cities, states, countries)
   - Example: "Coimbatore" from "based in Coimbatore"
   - Include all mentioned locations

IMPORTANT RULES:
- Extract ALL relevant tags - there is NO LIMIT on the number of tags
- NEVER extract generic adjectives (strong, professional, experienced)
- NEVER extract verbs (working, using, building)
- NEVER extract generic terms (tools, technologies, experience)
- If a term could be a skill or role, prefer the more specific category
- For ambiguous terms, include them only if they are clearly used in a professional context

Return a JSON object with three arrays: "roles", "skills", and "locations".

TEXT TO ANALYZE:
"${text}"
`;

    const response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.NVIDIA_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "meta/llama3-70b-instruct",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.05, // Very low for maximum consistency
        max_tokens: 4000, // Increased to handle large numbers of tags
        top_p: 0.9,
        frequency_penalty: 0.1,
        presence_penalty: 0.1,
        response_format: { type: "json_object" }
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error?.message || "LLM request failed");
    }

    const data = await response.json();
    console.log('LLM Raw Response:', JSON.stringify(data, null, 2));

    let tags;
    try {
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error("Empty response from LLM");
      
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("No JSON found in response");
      
      tags = JSON.parse(jsonMatch[0]);
    } catch (parseError) {
      console.error('Failed to parse LLM response:', parseError);
      console.error('Raw content:', data.choices?.[0]?.message?.content);
      throw new Error("Invalid response format from AI service");
    }

    // Comprehensive list of words to filter out
    const stopWords = new Set([
      // Articles, prepositions, conjunctions
      'a', 'an', 'the', 'and', 'or', 'but', 'with', 'for', 'in', 'at', 'of',
      'to', 'from', 'by', 'on', 'as', 'at', 'be', 'is', 'are', 'was', 'were',
      'am', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
      'will', 'would', 'should', 'could', 'may', 'might', 'must', 'can',
      'into', 'through', 'during', 'before', 'after', 'under', 'over', 'above',
      'below', 'between', 'out', 'off', 'up', 'down', 'about', 'against',
      'between', 'onto', 'since', 'until', 'upon', 'within', 'without',
      'across', 'after', 'along', 'around', 'before', 'behind', 'below',
      'beneath', 'beside', 'between', 'beyond', 'despite', 'except', 'inside',
      'outside', 'throughout', 'toward', 'under', 'underneath', 'unlike',
      'until', 'upon', 'versus', 'via', 'within',
      
      // Generic professional terms
      'professional', 'expert', 'specialist', 'experience', 'experienced',
      'years', 'year', 'strong', 'good', 'great', 'excellent', 'proven',
      'extensive', 'solid', 'skills', 'skill', 'tools', 'tool', 'knowledge',
      'proficient', 'familiar', 'competent', 'skilled', 'adept', 'capable',
      'knowledgeable', 'qualified', 'trained', 'certified', 'licensed',
      'background', 'ability', 'abilities', 'capability', 'capacity',
      'competence', 'expertise', 'mastery', 'proficiency', 'talent',
      'understanding', 'master', 'guru', 'ninja', 'rockstar', 'wizard',
      'passionate', 'enthusiastic', 'dedicated', 'committed', 'motivated',
      'driven', 'focused', 'ambitious', 'hardworking', 'reliable',
      'responsible', 'dependable', 'efficient', 'effective', 'productive',
      'creative', 'innovative', 'analytical', 'logical', 'strategic',
      'tactical', 'technical', 'functional', 'operational', 'organizational',
      'management', 'leadership', 'teamwork', 'collaboration', 'communication',
      'interpersonal', 'problem', 'solving', 'critical', 'thinking',
      'decision', 'making', 'time', 'management', 'project', 'planning',
      'organization', 'attention', 'detail', 'details', 'accuracy',
      'precise', 'precision', 'quality', 'quantity', 'speed', 'efficiency',
      'effective', 'effectiveness', 'performance', 'productivity',
      'results', 'oriented', 'goal', 'oriented', 'customer', 'focused',
      'client', 'focused', 'business', 'oriented', 'solution', 'oriented',
      'team', 'player', 'self', 'starter', 'quick', 'learner', 'fast',
      'rapid', 'quickly', 'easily', 'well', 'very', 'highly', 'extremely',
      'really', 'quite', 'rather', 'somewhat', 'slightly', 'fairly',
      'pretty', 'just', 'only', 'even', 'still', 'already', 'yet', 'also',
      'too', 'either', 'neither', 'both', 'all', 'any', 'each', 'every',
      'either', 'neither', 'few', 'many', 'several', 'some', 'such',
      'that', 'these', 'this', 'those', 'what', 'which', 'who', 'whom',
      'whose', 'how', 'when', 'where', 'why', 'whether', 'while', 'until',
      'unless', 'although', 'though', 'even', 'if', 'because', 'since',
      'so', 'than', 'that', 'till', 'unless', 'until', 'when', 'whenever',
      'where', 'wherever', 'whether', 'while', 'who', 'whoever', 'whom',
      'whose', 'why', 'both', 'each', 'either', 'neither', 'all', 'any',
      'every', 'few', 'many', 'several', 'some', 'such', 'no', 'none',
      'own', 'same', 'so', 'than', 'too', 'very', 'will', 'would',
      'shall', 'should', 'can', 'could', 'may', 'might', 'must', 'ought',
      'able', 'about', 'above', 'according', 'accordingly', 'across',
      'actually', 'after', 'afterwards', 'again', 'against', 'all', 'allow',
      'allows', 'almost', 'alone', 'along', 'already', 'also', 'although',
      'always', 'am', 'among', 'amongst', 'an', 'and', 'another', 'any',
      'anybody', 'anyhow', 'anyone', 'anything', 'anyway', 'anyways',
      'anywhere', 'apart', 'appear', 'appreciate', 'appropriate', 'are',
      'around', 'as', 'aside', 'ask', 'asking', 'associated', 'available',
      'away', 'awfully', 'be', 'became', 'because', 'become', 'becomes',
      'becoming', 'been', 'before', 'beforehand', 'behind', 'being',
      'believe', 'below', 'beside', 'besides', 'best', 'better', 'between',
      'beyond', 'both', 'brief', 'but', 'by', 'came', 'can', 'cannot',
      'cant', 'cause', 'causes', 'certain', 'certainly', 'changes',
      'clearly', 'co', 'com', 'come', 'comes', 'concerning', 'consequently',
      'consider', 'considering', 'contain', 'containing', 'contains',
      'corresponding', 'could', 'course', 'currently', 'definitely',
      'described', 'despite', 'did', 'different', 'do', 'does', 'doing',
      'done', 'down', 'downwards', 'during', 'each', 'edu', 'eg', 'eight',
      'either', 'else', 'elsewhere', 'enough', 'entirely', 'especially',
      'et', 'etc', 'even', 'ever', 'every', 'everybody', 'everyone',
      'everything', 'everywhere', 'ex', 'exactly', 'example', 'except',
      'far', 'few', 'fifth', 'first', 'five', 'followed', 'following',
      'follows', 'for', 'former', 'formerly', 'forth', 'four', 'from',
      'further', 'furthermore', 'get', 'gets', 'getting', 'given', 'gives',
      'go', 'goes', 'going', 'gone', 'got', 'gotten', 'greetings', 'had',
      'happens', 'hardly', 'has', 'have', 'having', 'he', 'hello', 'help',
      'hence', 'her', 'here', 'hereafter', 'hereby', 'herein', 'hereupon',
      'hers', 'herself', 'hi', 'him', 'himself', 'his', 'hither', 'hopefully',
      'how', 'howbeit', 'however', 'i', 'ie', 'if', 'ignored', 'immediate',
      'in', 'inasmuch', 'inc', 'indeed', 'indicate', 'indicated',
      'indicates', 'inner', 'insofar', 'instead', 'into', 'inward', 'is',
      'it', 'its', 'itself', 'just', 'keep', 'keeps', 'kept', 'know',
      'knows', 'known', 'last', 'lately', 'later', 'latter', 'latterly',
      'least', 'less', 'lest', 'let', 'like', 'liked', 'likely', 'little',
      'look', 'looking', 'looks', 'ltd', 'mainly', 'many', 'may', 'maybe',
      'me', 'mean', 'meanwhile', 'merely', 'might', 'more', 'moreover',
      'most', 'mostly', 'much', 'must', 'my', 'myself', 'name', 'namely',
      'nd', 'near', 'nearly', 'necessary', 'need', 'needs', 'neither',
      'never', 'nevertheless', 'new', 'next', 'nine', 'no', 'nobody',
      'non', 'none', 'noone', 'nor', 'normally', 'not', 'nothing', 'novel',
      'now', 'nowhere', 'obviously', 'of', 'off', 'often', 'oh', 'ok',
      'okay', 'old', 'on', 'once', 'one', 'ones', 'only', 'onto', 'or',
      'other', 'others', 'otherwise', 'ought', 'our', 'ours', 'ourselves',
      'out', 'outside', 'over', 'overall', 'own', 'particular', 'particularly',
      'per', 'perhaps', 'placed', 'please', 'plus', 'possible', 'presumably',
      'probably', 'provides', 'que', 'quite', 'qv', 'rather', 'rd', 're',
      'really', 'reasonably', 'regarding', 'regardless', 'regards',
      'relatively', 'right', 'said', 'same', 'saw', 'say', 'saying', 'says',
      'second', 'secondly', 'see', 'seeing', 'seem', 'seemed', 'seeming',
      'seems', 'seen', 'self', 'selves', 'sensible', 'sent', 'serious',
      'seriously', 'seven', 'several', 'shall', 'she', 'should', 'since',
      'six', 'so', 'some', 'somebody', 'somehow', 'someone', 'something',
      'sometime', 'sometimes', 'somewhat', 'somewhere', 'soon', 'sorry',
      'specified', 'specify', 'specifying', 'still', 'sub', 'such', 'sup',
      'sure', 'take', 'taken', 'tell', 'tends', 'th', 'than', 'thank',
      'thanks', 'thanx', 'that', 'thats', 'the', 'their', 'theirs', 'them',
      'themselves', 'then', 'thence', 'there', 'thereafter', 'thereby',
      'therefore', 'therein', 'theres', 'these', 'they', 'think', 'third',
      'this', 'thorough', 'thoroughly', 'those', 'though', 'three', 'through',
      'throughout', 'thru', 'thus', 'to', 'together', 'too', 'took', 'toward',
      'towards', 'tried', 'tries', 'truly', 'try', 'trying', 'twice', 'two',
      'un', 'under', 'unfortunately', 'unless', 'unlikely', 'until', 'unto',
      'up', 'upon', 'us', 'use', 'used', 'useful', 'uses', 'using', 'usually',
      'value', 'various', 'very', 'via', 'viz', 'vs', 'want', 'wants', 'was',
      'way', 'we', 'welcome', 'well', 'went', 'were', 'what', 'whatever',
      'when', 'whence', 'whenever', 'where', 'whereafter', 'whereas',
      'whereby', 'wherein', 'whereupon', 'wherever', 'whether', 'which',
      'while', 'whither', 'who', 'whoever', 'whole', 'whom', 'whose', 'why',
      'will', 'willing', 'wish', 'with', 'within', 'without', 'wonder',
      'would', 'yes', 'yet', 'you', 'your', 'yours', 'yourself', 'yourselves'
    ]);

    // Known technology mappings for proper capitalization
    const knownTech = {
      'ai': 'AI',
      'ml': 'Machine Learning',
      'javascript': 'JavaScript',
      'typescript': 'TypeScript',
      'nodejs': 'Node.js',
      'node.js': 'Node.js',
      'node': 'Node.js',
      'reactjs': 'React',
      'react.js': 'React',
      'react': 'React',
      'python': 'Python',
      'java': 'Java',
      'c++': 'C++',
      'c#': 'C#',
      'aws': 'AWS',
      'gcp': 'GCP',
      'azure': 'Azure',
      'sql': 'SQL',
      'nosql': 'NoSQL',
      'mysql': 'MySQL',
      'postgresql': 'PostgreSQL',
      'mongodb': 'MongoDB',
      'redis': 'Redis',
      'html': 'HTML',
      'css': 'CSS',
      'sass': 'Sass',
      'api': 'API',
      'rest': 'REST',
      'restful': 'RESTful API',
      'graphql': 'GraphQL',
      'docker': 'Docker',
      'kubernetes': 'Kubernetes',
      'k8s': 'Kubernetes',
      'git': 'Git',
      'github': 'GitHub',
      'gitlab': 'GitLab',
      'jenkins': 'Jenkins',
      'terraform': 'Terraform',
      'ansible': 'Ansible',
      'n8n': 'n8n',
      'zapier': 'Zapier',
      'automation': 'Automation',
      'automation engineering': 'Automation Engineering',
      'machine learning': 'Machine Learning',
      'deep learning': 'Deep Learning',
      'nlp': 'NLP',
      'computer vision': 'Computer Vision',
      'devops': 'DevOps',
      'ci/cd': 'CI/CD',
      'cloud computing': 'Cloud Computing',
      'microservices': 'Microservices',
      'agile': 'Agile',
      'scrum': 'Scrum',
      'jira': 'Jira',
      'figma': 'Figma',
      'photoshop': 'Photoshop',
      'illustrator': 'Illustrator',
      'ui/ux': 'UI/UX',
      'ux': 'UX',
      'ui': 'UI',
      'frontend': 'Frontend',
      'backend': 'Backend',
      'fullstack': 'Full Stack',
      'full stack': 'Full Stack',
      'engineering': 'Engineering',
      'designing': 'Design',
      'design': 'Design'
    };

    const result = {
      roles: [],
      skills: [],
      locations: []
    };

    // Process each category with enhanced cleaning and validation
    ['roles', 'skills', 'locations'].forEach(category => {
      const source = tags[category] || [];
      const processedTags = new Set(); // Track processed tags to avoid duplicates
      
      if (Array.isArray(source)) {
        result[category] = source
          .map(tag => {
            if (!tag) return null;
            
            // Clean the tag while preserving important characters
            let cleaned = String(tag)
              .trim()
              // Keep common technical characters: letters, numbers, spaces, and common symbols
              .replace(/^[^\w\s\-\/.#+&]+|[^\w\s\-\/.#+&]+$/g, '')
              // Normalize spaces and trim
              .replace(/\s+/g, ' ')
              .trim();
            
            // Skip if empty after cleaning
            if (!cleaned) return null;
            
            // Special processing for skills
            if (category === 'skills') {
              const lower = cleaned.toLowerCase();
              
              // Check if it's a known technology with standardized name
              if (knownTech[lower]) {
                cleaned = knownTech[lower];
              } 
              // Preserve version numbers and special formats
              else if (/^[a-z0-9.#+-]+$/i.test(cleaned)) {
                // Keep original formatting for technical terms with versions (e.g., Python 3.8, C# 9.0)
                cleaned = cleaned
                  .split(' ')
                  .map((part, i) => {
                    if (i === 0) {
                      // First word title case unless it's an acronym
                      return part.length <= 3 && part === part.toUpperCase() 
                        ? part 
                        : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
                    }
                    return part; // Keep version numbers and other parts as-is
                  })
                  .join(' ');
              }
            } else {
              // Title case for roles and locations
              cleaned = cleaned.split(' ')
                .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
                .join(' ');
            }
            
            return cleaned;
          })
          .filter(tag => {
            if (!tag || tag.length < 2) return false;
            
            const lower = tag.toLowerCase();
            const words = lower.split(/\s+/);
            
            // Skip if all words are stop words
            if (words.every(word => stopWords.has(word))) return false;
            
            // Skip pure numbers or single characters
            if (/^\d+$/.test(tag) || tag.length === 1) return false;
            
            // Must contain at least one letter
            if (!/[a-zA-Z]/.test(tag)) return false;
            
            // Special case: allow version numbers after a word (e.g., "Python 3.8")
            if (/^[a-z0-9#+.-]+\s+[0-9.]+$/i.test(tag)) return true;
            
            // Skip if it's just a single common word
            if (words.length === 1 && stopWords.has(lower)) return false;
            
            // Skip if it's a generic verb or adjective
            const firstWord = words[0];
            if (stopWords.has(firstWord) && words.length === 1) return false;
            
            // Skip if it's too generic (single word that's not in knownTech)
            if (words.length === 1 && !knownTech[lower] && firstWord.length < 4) return false;
            
            // For skills, ensure they're technical or in knownTech
            if (category === 'skills' && !knownTech[lower] && words.length === 1) {
              // Allow common tech terms that might not be in knownTech yet
              const techPatterns = [
                /^[a-z]+script$/i, // JavaScript, TypeScript
                /^[a-z]+\.?js$/i,  // Node.js, React.js
                /^[a-z]+[0-9.]+$/,  // Python3, Java8
                /^[a-z]+-[a-z]+$/,  // machine-learning, data-science
                /^[a-z]+[0-9]*$/i,  // Python, Java, C, C++, C#
                /^[a-z]+[-_][a-z0-9]+/i, // deep-learning, web-dev
                /^[a-z]+\.?[a-z]+$/i // node.js, react.js
              ];
              
              if (!techPatterns.some(pattern => pattern.test(lower))) {
                return false;
              }
            }
            
            return true;
          })
          .filter(tag => tag !== 'undefined');
        
        // Remove case-insensitive duplicates
        const seen = new Set();
        result[category] = result[category].filter(tag => {
          const lower = tag.toLowerCase();
          if (seen.has(lower)) return false;
          seen.add(lower);
          return true;
        });
      }
    });

    console.log('Processed tags:', JSON.stringify(result, null, 2));
    console.log(`Extracted: ${result.roles.length} roles, ${result.skills.length} skills, ${result.locations.length} locations`);
    
    // Fallback: if still no useful tags, do manual extraction
    if (result.roles.length === 0 && result.skills.length === 0 && result.locations.length === 0) {
      console.warn('LLM extraction failed, using manual fallback');
      
      // Manual extraction as last resort
      const words = text.toLowerCase().split(/[\s,;.!?]+/);
      const manualSkills = [];
      
      // Check each word against known technologies
      words.forEach(word => {
        if (knownTech[word]) {
          manualSkills.push(knownTech[word]);
        }
      });
      
      if (manualSkills.length > 0) {
        result.skills = [...new Set(manualSkills)];
      }
    }

    return result;

  } catch (err) {
    console.error("LLM extraction error:", err);
    
    // Emergency fallback - extract any technical-looking words
    const words = text.split(/[\s,;.!?]+/)
      .map(w => w.trim())
      .filter(w => w.length > 2)
      .filter(w => !/^(in|at|with|for|the|and|or)$/i.test(w))
      .slice(0, 10);
    
    return { 
      roles: [], 
      skills: words,
      locations: [] 
    };
  }
}

// =====================================================
// API: Save Profile
// =====================================================
app.post('/api/save-profile', async (req, res) => {
  try {
    const { name, skills, location, description, tags } = req.body;
    
    if (!name || !skills || !location) {
      return res.status(400).json({ 
        success: false, 
        error: 'Name, skills, and location are required'
      });
    }
    
    const skillsArray = Array.isArray(skills) ? skills : skills.split(',').map(s => s.trim());
    
    let tagsArray = [];
    if (tags) {
      tagsArray = Array.isArray(tags) ? tags : tags.split(',').map(t => t.trim());
    }
    
    const { data, error } = await supabase
      .from('profiles')
      .insert([{ 
        name, 
        skills: skillsArray,
        location: location.toLowerCase(),
        description,
        tags: tagsArray,
        created_at: new Date()
      }])
      .select();
      
    if (error) {
      console.error('Database error:', error);
      return res.status(500).json({ 
        success: false, 
        error: 'Database error: ' + error.message 
      });
    }
    
    res.json({ 
      success: true, 
      data: data[0]
    });
    
  } catch (error) {
    console.error('Save profile error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error: ' + error.message 
    });
  }
});

// =====================================================
// API: Search Profiles
// =====================================================
app.get('/api/search', async (req, res) => {
  try {
    const { query } = req.query;
    
    if (!query) {
      return res.status(400).json({ 
        success: false, 
        error: 'Search query is required' 
      });
    }

    console.log(`Searching for: ${query}`);
    
    // Search in profiles
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .or(`name.ilike.%${query}%,skills.cs.{"${query}"}`);
      
    if (profileError) {
      console.error('Search error:', profileError);
      return res.status(500).json({ 
        success: false, 
        error: 'Search error: ' + profileError.message 
      });
    }
    
    // Add matched tags to profiles
    const profilesWithMatches = profiles.map(profile => {
      const _matchedTags = {
        skills: [],
        locations: [],
        names: []
      };
      
      // Check for name matches
      if (profile.name && profile.name.toLowerCase().includes(query.toLowerCase())) {
        _matchedTags.names.push(profile.name);
      }
      
      // Check for location matches
      if (profile.location && profile.location.toLowerCase().includes(query.toLowerCase())) {
        _matchedTags.locations.push(profile.location);
      }
      
      // Check for skill matches
      if (Array.isArray(profile.skills)) {
        _matchedTags.skills = profile.skills.filter(skill => 
          skill && skill.toLowerCase().includes(query.toLowerCase())
        );
      }
      
      return {
        ...profile,
        _matchedTags,
        _matchPercentage: 0 // Will be calculated by the client
      };
    });

    // Search in tags
    const { data: tagResults, error: tagError } = await supabase
      .from('profiles')
      .select('*')
      .contains('tags', [query]);
      
    if (tagError) {
      console.error('Tag search error:', tagError);
      return res.status(500).json({ 
        success: false, 
        error: 'Tag search error: ' + tagError.message 
      });
    }
    
    // Add matched tags to tag results
    const tagResultsWithMatches = tagResults.map(profile => {
      const _matchedTags = {
        skills: [],
        locations: [],
        names: []
      };
      
      // Check for tag matches
      if (Array.isArray(profile.tags)) {
        _matchedTags.skills = profile.tags.filter(tag => 
          tag && tag.toLowerCase().includes(query.toLowerCase())
        );
      }
      
      return {
        ...profile,
        _matchedTags,
        _matchPercentage: 0 // Will be calculated by the client
      };
    });

    // Combine and deduplicate results
    const results = [...profilesWithMatches];
    const profileIds = new Set(profilesWithMatches.map(p => p.id));
    
    // Merge tag results with profile matches
    tagResultsWithMatches.forEach(profile => {
      const existingIndex = results.findIndex(p => p.id === profile.id);
      if (existingIndex >= 0) {
        // Merge matched tags if profile already exists
        const existingProfile = results[existingIndex];
        results[existingIndex] = {
          ...existingProfile,
          _matchedTags: {
            skills: [...new Set([
              ...(existingProfile._matchedTags?.skills || []),
              ...(profile._matchedTags?.skills || [])
            ])],
            locations: [...new Set([
              ...(existingProfile._matchedTags?.locations || []),
              ...(profile._matchedTags?.locations || [])
            ])],
            names: [...new Set([
              ...(existingProfile._matchedTags?.names || []),
              ...(profile._matchedTags?.names || [])
            ])]
          }
        };
      } else if (!profileIds.has(profile.id)) {
        // Add new profile with matched tags
        results.push(profile);
        profileIds.add(profile.id);
      }
    });

    console.log(`Found ${results.length} results for query: ${query}`);
    
    res.json({ 
      success: true, 
      count: results.length,
      results 
    });
    
  } catch (error) {
    console.error('Search endpoint error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error: ' + error.message 
    });
  }
});

// =====================================================
// API: Calculate Profile Relevance Score
// =====================================================
app.post('/api/calculate-relevance', (req, res) => {
  try {
    const { query, profile } = req.body;
    
    if (!query || !profile) {
      return res.status(400).json({ 
        success: false, 
        error: 'Query and profile are required' 
      });
    }

    // Convert query to lowercase for case-insensitive matching
    const queryLower = query.toLowerCase().trim();
    const queryWords = queryLower.split(/\s+/);
    
    // 1️⃣ LOCATION MATCH (50% weight)
    const locationLower = (profile.location || '').toLowerCase();
    const locationMatch = locationLower && (
      queryLower.includes(locationLower) || 
      locationLower.includes(queryLower)
    );
    
    // 2️⃣ NAME MATCH (20% weight)
    const nameLower = (profile.name || '').toLowerCase();
    const nameMatch = queryWords.some(word => 
      nameLower.includes(word) || 
      nameLower.split(/\s+/).some(namePart => namePart.startsWith(word))
    );
    
    // 3️⃣ SKILLS/TAGS MATCH (30% weight)
    const allTags = [
      ...(profile.skills || []).map(s => s.toLowerCase()),
      ...(profile.tags || []).map(t => t.toLowerCase())
    ];
    
    const uniqueTags = [...new Set(allTags)];
    const matchedTags = uniqueTags.filter(tag => 
      queryWords.some(word => tag.includes(word) || word.includes(tag))
    );
    
    const totalTags = uniqueTags.length;
    const tagMatchRatio = totalTags > 0 ? matchedTags.length / totalTags : 0;
    
    // Calculate scores
    let locationScore = locationMatch ? 50 : 0;
    let nameScore = nameMatch ? 20 : 0;
    let tagScore = Math.min(tagMatchRatio * 30, 30);
    
    // Apply location match rule
    if (!locationMatch) {
      tagScore = Math.min(tagScore, 30 * 0.8); // Max 80% of tag score if no location match
    }
    
    // Calculate final percentage (rounded to nearest whole number)
    let matchPercentage = Math.round(locationScore + nameScore + tagScore);
    
    // Ensure at least 1% if there's any match
    if ((locationMatch || nameMatch || matchedTags.length > 0) && matchPercentage === 0) {
      matchPercentage = 1;
    }
    
    // Generate reason
    let reason = [];
    if (locationMatch) reason.push('location match');
    if (nameMatch) reason.push('name match');
    if (matchedTags.length > 0) reason.push(`${matchedTags.length} tag(s) matched`);
    
    res.json({
      success: true,
      data: {
        locationMatched: locationMatch,
        nameMatched: nameMatch,
        matchedTags: matchedTags, // Return the actual matched tags array
        totalTags: totalTags,
        matchPercentage: `${matchPercentage}%`,
        reason: reason.length > 0 ? 
          `Matched by ${reason.join(', ')}` : 
          'No matches found'
      }
    });
    
  } catch (error) {
    console.error('Relevance calculation error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to calculate relevance: ' + error.message
    });
  }
});

// =====================================================
// START SERVER
// =====================================================
app.listen(PORT, () => {
  console.log(`✅ Server running on port ${PORT}`);
  console.log(`🌐 Access the app at: http://localhost:${PORT}`);
});

// Handle failed promises
process.on("unhandledRejection", (err) => {
  console.error("Unhandled Rejection:", err);
  process.exit(1);
});

module.exports = app;
