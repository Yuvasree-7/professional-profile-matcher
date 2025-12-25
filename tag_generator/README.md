# Tag Generation Service

This service generates relevant tags from job descriptions using NLP techniques. It processes text in chunks of 4-5 lines, taking about 10 seconds per chunk to analyze the content.

## Features
- Extracts entities like skills, locations, and job titles using NER (Named Entity Recognition)
- Identifies job-related keywords and categories
- Processes text in chunks for better accuracy
- Returns up to 10 most relevant tags by default (configurable)
- Provides tag types and confidence scores

## Setup

1. Install Python 3.7+ if not already installed
2. Navigate to the tag_generator directory:
   ```bash
   cd path/to/match-application/tag_generator
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

## Running the Service

Start the Flask server:
```bash
python app.py
```

The service will be available at `http://localhost:5001`

## API Endpoint

### Generate Tags

**Endpoint:** `POST /generate-tags`

**Request Body:**
```json
{
    "description": "Job description text here...",
    "max_tags": 10
}
```

**Response:**
```json
{
    "success": true,
    "tags": [
        {
            "tag": "Python",
            "type": "skill",
            "score": 0.95
        },
        {
            "tag": "Bangalore",
            "type": "location",
            "score": 0.92
        }
    ]
}
```

## Integration with Node.js Backend

You can call this service from your Node.js backend using the `axios` library:

```javascript
const axios = require('axios');

async function generateTags(description) {
    try {
        const response = await axios.post('http://localhost:5001/generate-tags', {
            description: description,
            max_tags: 10
        });
        return response.data.tags;
    } catch (error) {
        console.error('Error generating tags:', error);
        return [];
    }
}
```

## Customization

You can customize the tag generation by modifying the `job_keywords` dictionary in `tag_generator.py` to include specific terms relevant to your use case.
