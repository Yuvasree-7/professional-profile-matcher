from transformers import pipeline, AutoTokenizer, AutoModelForTokenClassification
from typing import List, Dict, Any
import torch
import re
import time

class TagGenerator:
    def __init__(self):
        # Load NER model for extracting entities like skills, locations, etc.
        self.ner_model = pipeline(
            "ner",
            model="dbmdz/bert-large-cased-finetuned-conll03-english",
            aggregation_strategy="simple"
        )
        
        # Common job-related keywords to look for
        self.job_keywords = {
            'skills': ['python', 'javascript', 'java', 'c++', 'react', 'node', 'sql', 'aws', 'docker', 'machine learning',
                     'data analysis', 'project management', 'team leadership', 'problem solving', 'communication'],
            'experience': ['years', 'yr', 'experience', 'exp', 'experienced', 'fresher', 'internship'],
            'education': ['bachelor', 'master', 'phd', 'degree', 'diploma', 'b.tech', 'm.tech', 'b.e', 'mba'],
            'location': ['hyderabad', 'banglore', 'mumbai', 'delhi', 'chennai', 'pune', 'remote', 'work from home'],
            'employment_type': ['full-time', 'part-time', 'contract', 'internship', 'freelance']
        }

    def extract_entities(self, text: str) -> Dict[str, List[str]]:
        """Extract named entities from the text using NER model."""
        entities = self.ner_model(text)
        return entities

    def extract_keywords(self, text: str) -> Dict[str, List[str]]:
        """Extract keywords based on predefined job-related terms."""
        text_lower = text.lower()
        extracted = {}
        
        for category, keywords in self.job_keywords.items():
            found = []
            for keyword in keywords:
                if re.search(r'\b' + re.escape(keyword) + r'\b', text_lower):
                    found.append(keyword)
            if found:
                extracted[category] = found
        
        return extracted

    def generate_tags(self, description: str, max_tags: int = 10) -> List[Dict[str, str]]:
        """Generate tags from job description."""
        start_time = time.time()
        
        # Process the text in chunks of 4-5 lines
        lines = [line.strip() for line in description.split('\n') if line.strip()]
        chunks = [' '.join(lines[i:i+5]) for i in range(0, len(lines), 5)]
        
        all_entities = []
        all_keywords = {}
        
        for chunk in chunks:
            # Simulate reading time (10 seconds per chunk)
            time.sleep(10)
            
            # Extract entities and keywords
            entities = self.extract_entities(chunk)
            keywords = self.extract_keywords(chunk)
            
            all_entities.extend(entities)
            for k, v in keywords.items():
                if k in all_keywords:
                    all_keywords[k].extend(v)
                else:
                    all_keywords[k] = v
        
        # Process and format the results
        tags = []
        
        # Add entity-based tags
        entity_types = set()
        for entity in all_entities:
            entity_type = entity['entity_group']
            if entity_type not in entity_types and entity['score'] > 0.8:  # Only high confidence entities
                tags.append({
                    'tag': entity['word'].strip(),
                    'type': entity_type.lower(),
                    'score': float(entity['score'])
                })
                entity_types.add(entity_type)
        
        # Add keyword-based tags
        for category, words in all_keywords.items():
            for word in words:
                if word not in [t['tag'].lower() for t in tags]:
                    tags.append({
                        'tag': word.title(),
                        'type': category,
                        'score': 0.9  # Slightly lower confidence than NER
                    })
        
        # Sort by score and limit to max_tags
        tags.sort(key=lambda x: x['score'], reverse=True)
        
        # Ensure unique tags
        unique_tags = []
        seen = set()
        for tag in tags:
            if tag['tag'].lower() not in seen:
                unique_tags.append(tag)
                seen.add(tag['tag'].lower())
                if len(unique_tags) >= max_tags:
                    break
        
        processing_time = time.time() - start_time
        print(f"Generated {len(unique_tags)} tags in {processing_time:.2f} seconds")
        
        return unique_tags

# Example usage
if __name__ == "__main__":
    tagger = TagGenerator()
    
    sample_description = """
    We are looking for a Senior Python Developer with 5+ years of experience.
    The candidate should have strong skills in Python, Django, and React.
    Experience with AWS and Docker is a plus.
    This is a full-time position based in Bangalore.
    The role requires excellent problem-solving skills and the ability to work in a team.
    """
    
    tags = tagger.generate_tags(sample_description)
    print("\nGenerated Tags:")
    for tag in tags:
        print(f"- {tag['tag']} ({tag['type']}): {tag['score']:.2f}")
